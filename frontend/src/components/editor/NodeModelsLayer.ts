import * as maplibregl from 'maplibre-gl';
import type { NodeType } from '../../types/diagram';
import { nodeModel, toneColors, type Rgb } from './nodeModels';
import { MODEL_SELECTED_SCALE, metersPerPixel, modelFootprintPx, shaderHeight, translatedMatrix } from './mapModel';

/** A node as the 3D layer draws it. */
export interface ModelInstance {
  id: string;
  type: NodeType;
  lngLat: [number, number];
  /** The node's group colour (0..1 channels). */
  color: Rgb;
  selected: boolean;
  /** A REMOVED node: drawn grey and smaller. */
  faded: boolean;
}

const FADED: Rgb = [0.62, 0.65, 0.69];
/** Floats per vertex: mercator x, y, elevation (metres), normal x, y, z, colour r, g, b. */
const STRIDE = 9;

const VERTEX_SHADER = (prelude: string, define: string) => `#version 300 es
${prelude}
${define}
in vec3 a_pos;
in vec3 a_normal;
in vec3 a_color;
out vec3 v_color;
void main() {
  gl_Position = projectTileFor3D(a_pos.xy, a_pos.z);
  vec3 light = normalize(vec3(-0.45, -0.6, 0.85));
  float diffuse = max(dot(normalize(a_normal), light), 0.0);
  v_color = a_color * (0.5 + 0.55 * diffuse);
}`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec3 v_color;
out vec4 fragColor;
void main() {
  fragColor = vec4(v_color, 1.0);
}`;

interface Program {
  program: WebGLProgram;
  attributes: { pos: number; normal: number; color: number };
  uniforms: Record<string, WebGLUniformLocation | null>;
}

const PROJECTION_UNIFORMS = [
  'u_projection_matrix',
  'u_projection_fallback_matrix',
  'u_projection_tile_mercator_coords',
  'u_projection_clipping_plane',
  'u_projection_transition',
] as const;

/**
 * A MapLibre custom layer that draws the small 3D model of every placed node (see `nodeModels`). It uses MapLibre's
 * own projection code in the shader (`projectTileFor3D`), so the same layer works on the flat map and on the globe,
 * and it shares the map's depth buffer so models hide behind each other correctly.
 *
 * Models keep a fixed size on screen ({@link modelFootprintPx}, a little smaller on the whole globe): the vertices are rebuilt every frame
 * from the camera, which is cheap for the tens to hundreds of nodes of a version. Nodes on the far side of the globe
 * are skipped. Nothing here is interactive: the map keeps an invisible marker over each model for clicks, drags and
 * keyboard focus.
 */
export class NodeModelsLayer implements maplibregl.CustomLayerInterface {
  readonly id: string;
  readonly type = 'custom' as const;
  readonly renderingMode = '3d' as const;

  private map: maplibregl.Map | null = null;
  private programs = new Map<string, Program>();
  private buffer: WebGLBuffer | null = null;
  private instances: ModelInstance[] = [];
  private data = new Float32Array(0);
  /** Where each model's vertices start in `data`, and the mercator position they are relative to (flat map only). */
  private ranges: { first: number; count: number; x: number; y: number }[] = [];
  private enabled = true;
  private failed = false;
  private readonly onFailure?: () => void;

  /** `onFailure` runs once if the GPU refuses the shaders: the map then keeps showing flat markers. */
  constructor(id: string, onFailure?: () => void) {
    this.id = id;
    this.onFailure = onFailure;
  }

  /** Replaces the nodes drawn and repaints. */
  setInstances(instances: ModelInstance[]) {
    this.instances = instances;
    this.map?.triggerRepaint();
  }

  /** The 2D view hides the models without removing the layer. */
  setEnabled(enabled: boolean) {
    this.enabled = enabled;
    this.map?.triggerRepaint();
  }

  onAdd(map: maplibregl.Map, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map;
    this.buffer = gl.createBuffer();
  }

  onRemove(_map: maplibregl.Map, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    for (const { program } of this.programs.values()) gl.deleteProgram(program);
    this.programs.clear();
    if (this.buffer) gl.deleteBuffer(this.buffer);
    this.buffer = null;
    this.map = null;
  }

  render(gl: WebGLRenderingContext | WebGL2RenderingContext, options: maplibregl.CustomRenderMethodInput) {
    const map = this.map;
    if (!map || !this.buffer || !this.enabled || this.failed || this.instances.length === 0) return;
    const program = this.program(gl, options.shaderData);
    if (!program) {
      this.failed = true;
      this.onFailure?.();
      return;
    }

    const projection = options.defaultProjectionData;
    // On the flat map every model is stored relative to its own position and drawn with its own matrix (float32 is
    // too coarse for absolute coordinates when zoomed in far); on the globe the shader needs the absolute position.
    const relative = options.shaderData.variantName === 'mercator';
    const count = this.fill(map, projection.projectionTransition, relative);
    if (count === 0) return;

    gl.useProgram(program.program);
    const u = program.uniforms;
    gl.uniformMatrix4fv(u.u_projection_matrix, false, new Float32Array(projection.mainMatrix));
    gl.uniformMatrix4fv(u.u_projection_fallback_matrix, false, new Float32Array(projection.fallbackMatrix));
    gl.uniform4f(u.u_projection_tile_mercator_coords, ...projection.tileMercatorCoords);
    gl.uniform4f(u.u_projection_clipping_plane, ...projection.clippingPlane);
    gl.uniform1f(u.u_projection_transition, projection.projectionTransition);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, count * STRIDE), gl.DYNAMIC_DRAW);
    const bytes = Float32Array.BYTES_PER_ELEMENT;
    const { pos, normal, color } = program.attributes;
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 3, gl.FLOAT, false, STRIDE * bytes, 0);
    gl.enableVertexAttribArray(normal);
    gl.vertexAttribPointer(normal, 3, gl.FLOAT, false, STRIDE * bytes, 3 * bytes);
    gl.enableVertexAttribArray(color);
    gl.vertexAttribPointer(color, 3, gl.FLOAT, false, STRIDE * bytes, 6 * bytes);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    if (relative) {
      for (const { first, count: n, x, y } of this.ranges) {
        gl.uniformMatrix4fv(u.u_projection_matrix, false, translatedMatrix(projection.mainMatrix, x, y));
        gl.drawArrays(gl.TRIANGLES, first, n);
      }
    } else {
      gl.drawArrays(gl.TRIANGLES, 0, count);
    }
    gl.disableVertexAttribArray(pos);
    gl.disableVertexAttribArray(normal);
    gl.disableVertexAttribArray(color);
  }

  /**
   * Writes the vertices of every visible model into `data` for the current camera; returns the vertex count.
   * `transition` is how much of the view is still the globe (1) against the flat map (0): it decides the unit of the
   * vertex heights (see {@link shaderHeight}).
   */
  private fill(map: maplibregl.Map, transition: number, relative: boolean): number {
    const zoom = map.getZoom();
    // At the centre of the view a pixel covers this many metres; the models are sized from it.
    const unitMeters = modelFootprintPx(zoom) * metersPerPixel(zoom, map.getCenter().lat);
    const transform = (map as unknown as { transform?: { isLocationOccluded?: (l: maplibregl.LngLat) => boolean } }).transform;

    const visible = this.instances.filter((instance) => {
      const lngLat = new maplibregl.LngLat(instance.lngLat[0], instance.lngLat[1]);
      return !transform?.isLocationOccluded?.(lngLat);
    });
    const total = visible.reduce((sum, instance) => sum + nodeModel(instance.type).tones.length, 0);
    if (this.data.length < total * STRIDE) this.data = new Float32Array(Math.ceil(total * 1.5) * STRIDE);
    const out = this.data;

    this.ranges = [];
    let v = 0;
    for (const instance of visible) {
      const first = v;
      const mesh = nodeModel(instance.type);
      const origin = maplibregl.MercatorCoordinate.fromLngLat(instance.lngLat, 0);
      const size = unitMeters * (instance.selected ? MODEL_SELECTED_SCALE : instance.faded ? 0.8 : 1);
      // Horizontal metres to mercator units at the node's latitude; height stays in metres.
      const mercatorPerMeter = origin.meterInMercatorCoordinateUnits();
      const horizontal = size * mercatorPerMeter;
      const base = instance.faded ? FADED : instance.selected ? brighten(instance.color) : instance.color;
      const colors = toneColors(base).map((c) => (instance.faded ? grey(c) : c));
      const { positions, normals, tones } = mesh;
      for (let i = 0; i < tones.length; i++) {
        const o = v * STRIDE;
        out[o] = (relative ? 0 : origin.x) + positions[i * 3] * horizontal;
        // Model y points north; mercator y grows southwards.
        out[o + 1] = (relative ? 0 : origin.y) - positions[i * 3 + 1] * horizontal;
        out[o + 2] = shaderHeight(positions[i * 3 + 2] * size, mercatorPerMeter, transition);
        out[o + 3] = normals[i * 3];
        out[o + 4] = normals[i * 3 + 1];
        out[o + 5] = normals[i * 3 + 2];
        const c = colors[tones[i]];
        out[o + 6] = c[0];
        out[o + 7] = c[1];
        out[o + 8] = c[2];
        v++;
      }
      this.ranges.push({ first, count: v - first, x: origin.x, y: origin.y });
    }
    return v;
  }

  /** One program per projection variant (mercator, globe), compiled on first use. */
  private program(
    gl: WebGLRenderingContext | WebGL2RenderingContext,
    shaderData: maplibregl.CustomRenderMethodInput['shaderData'],
  ): Program | null {
    const cached = this.programs.get(shaderData.variantName);
    if (cached) return cached;
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    };
    const vertex = compile(gl.VERTEX_SHADER, VERTEX_SHADER(shaderData.vertexShaderPrelude, shaderData.define));
    const fragment = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    const program = gl.createProgram();
    if (!vertex || !fragment || !program) return null;
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return null;
    }
    const uniforms: Program['uniforms'] = {};
    for (const name of PROJECTION_UNIFORMS) uniforms[name] = gl.getUniformLocation(program, name);
    const entry: Program = {
      program,
      attributes: {
        pos: gl.getAttribLocation(program, 'a_pos'),
        normal: gl.getAttribLocation(program, 'a_normal'),
        color: gl.getAttribLocation(program, 'a_color'),
      },
      uniforms,
    };
    this.programs.set(shaderData.variantName, entry);
    return entry;
  }
}

function brighten(color: Rgb): Rgb {
  return color.map((c) => Math.min(1, c * 0.7 + 0.3)) as Rgb;
}

function grey(color: Rgb): Rgb {
  const l = 0.3 * color[0] + 0.59 * color[1] + 0.11 * color[2];
  return [l, l, l];
}

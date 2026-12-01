/*
 * The four React hooks the diagram hooks use, without a DOM: state changes made in the same tick are applied in one
 * render (React batches them too) and effects run after each render whose dependencies changed. Not a test file.
 */
export function createHookRuntime() {
  const slots = [];
  let index = 0;
  let body = null;
  let scheduled = false;
  let pending = [];
  const runtime = { result: undefined };
  const changed = (a, b) => !a || !b || a.length !== b.length || a.some((value, i) => !Object.is(value, b[i]));

  function render() {
    scheduled = false;
    index = 0;
    runtime.result = body();
    const effects = pending;
    pending = [];
    for (const { slot, effect } of effects) {
      slot.cleanup?.();
      slot.cleanup = effect();
    }
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(render);
  }

  runtime.react = {
    useState(initial) {
      const slot = (slots[index++] ??= { value: typeof initial === 'function' ? initial() : initial });
      slot.set ??= (next) => {
        const value = typeof next === 'function' ? next(slot.value) : next;
        if (Object.is(value, slot.value)) return;
        slot.value = value;
        schedule();
      };
      return [slot.value, slot.set];
    },
    useRef(initial) {
      return (slots[index++] ??= { ref: { current: initial } }).ref;
    },
    useCallback(callback, deps) {
      const slot = (slots[index++] ??= {});
      if (changed(slot.deps, deps)) Object.assign(slot, { deps, value: callback });
      return slot.value;
    },
    useEffect(effect, deps) {
      const slot = (slots[index++] ??= {});
      if (changed(slot.deps, deps)) {
        slot.deps = deps;
        pending.push({ slot, effect });
      }
    },
  };
  /** Waits for the requests of the mocked API and the renders they cause. */
  runtime.settle = () => new Promise((resolve) => setTimeout(resolve, 20));
  runtime.mount = async (hook) => {
    body = hook;
    render();
    await runtime.settle();
  };
  return runtime;
}

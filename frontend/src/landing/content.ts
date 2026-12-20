export const challenges = [
  ["Información fragmentada", "Los datos técnicos y financieros viven en archivos distintos. ¿Qué supuestos comparten?"],
  ["Incertidumbre operativa", "Una parada o una pérdida de capacidad cambia el caudal. ¿Cómo impacta en el retorno?"],
  ["Decisiones difíciles de justificar", "Si cambian las hipótesis, ¿cómo le explicás al equipo qué alternativa sigue siendo conveniente?"]
] as const;

export const steps = [
  ["Modelá la cadena", "Conectá pozos, gasoductos, plantas y terminales. Definí capacidades y costos para representar el proyecto de tu equipo."],
  ["Modificá un supuesto", "Creá una versión del modelo y cambiá la capacidad o la inversión de un eslabón. Conservá el escenario base para explicar qué cambió."],
  ["Compará resultados", "Revisá volumen exportado, VAN, TIR y recupero. Explorá la incertidumbre con rondas probabilísticas y exportá los resultados en CSV."]
] as const;

export const benefits = [
  ["Una visión integral", "Ubicá las instalaciones en un mapa 2D o 3D y seguí sus conexiones desde la extracción hasta el consumo o la exportación."],
  ["Cuellos de botella visibles", "Detectá qué nodo trabaja al límite antes de destinar capital a otra parte de la cadena."],
  ["Incertidumbre cuantificada", "Explorá el rango de resultados de las rondas simuladas y la probabilidad de obtener un VAN positivo."],
  ["El retorno de cada cambio", "Combiná inversiones, ingresos, costos e impuestos con los volúmenes del modelo y revisá el flujo de fondos año a año."],
  ["Alternativas comparables", "Identificá qué escenario genera más valor, por cuánto supera al siguiente y qué ventajas ofrece cada opción."],
  ["Cambios con historial", "Probá variantes en paralelo, asigná permisos por versión y resolvé diferencias antes de integrar el trabajo del equipo."]
] as const;

export const comparison = [
  ["Planillas por instalación", "Cadena conectada"],
  ["Supuestos en distintos archivos", "Escenarios sobre una misma versión"],
  ["Copias para cada revisión", "Árbol de versiones y permisos"],
  ["Comparación manual de cifras", "Indicadores y diferencias por alternativa"],
  ["Informes técnicos y financieros por separado", "Volúmenes y flujos de fondos vinculados"],
  ["Conclusiones armadas a mano", "Resumen con ventajas y restricciones"]
] as const;

export const profiles = [
  {
    id: "tecnico",
    tab: "Analista técnico",
    title: "¿Dónde se limita el caudal?",
    text: "El equipo técnico conecta las instalaciones y revisa sus capacidades. En el caso de la Cuenca Neuquina, el gasoducto admite solo dos tercios de lo que puede entregar el pozo.",
    label: "Capacidad del modelo base · Unidades/h",
    values: [
      ["Pozo Norte", "120"],
      ["Gasoducto", "80"]
    ]
  },
  {
    id: "finanzas",
    tab: "Analista financiero",
    title: "¿Qué retorno tiene la ampliación?",
    text: "El analista financiero revisa los desembolsos, los ingresos y la tasa de descuento. Puede contrastar el valor actual neto de las dos alternativas con el mismo presupuesto.",
    label: "VAN por alternativa · USD",
    values: [
      ["Ampliar el pozo", "303.636,36"],
      ["Ampliar el gasoducto", "526.363,64"]
    ]
  },
  {
    id: "gerencia",
    tab: "Gerente de proyecto",
    title: "¿Qué cambió entre versiones?",
    text: "Quien lidera el proyecto asigna permisos y organiza el trabajo en paralelo. Si un cliente cambia una hipótesis, la consultora puede recalcular y explicar la diferencia.",
    label: "Versiones del proyecto",
    values: [
      ["Modelo base", ""],
      ["↳ Mayor producción", "Pozo a 160 u/h"],
      ["↳ Mayor transporte", "Gasoducto a 120 u/h"]
    ]
  },
  {
    id: "direccion",
    tab: "Directivo",
    title: "¿Qué alternativa conviene priorizar?",
    text: "La dirección consulta las conclusiones, los riesgos y las diferencias de valor. En este ejemplo, ampliar el transporte permite aprovechar la capacidad disponible del pozo.",
    label: "Ampliar el gasoducto frente al caso base",
    values: [
      ["Exportación", "+50 %"],
      ["Variación del VAN", "+USD 175.454,55"]
    ]
  }
] as const;

export const plans = [
  {
    name: "Individual",
    description: "Particulares, estudiantes y profesionales independientes",
    features: [
      ["Usuarios", "1"],
      ["Proyectos activos", "5"],
      ["Escenarios por comparación", "Hasta 3"],
      ["Importación masiva de nodos", "No incluido"],
      ["Permisos y versiones en equipo", "No incluido"],
      ["Múltiples organizaciones", "No incluido"],
      ["Capacitación personalizada", "No incluida"],
      ["Soporte", "Estándar"]
    ],
    location: "plan_individual",
    cta: "Consultar plan"
  },
  {
    name: "Profesional",
    description: "PyMEs y consultoras con varios proyectos en paralelo",
    features: [
      ["Usuarios", "Hasta 10"],
      ["Proyectos activos", "Hasta 20"],
      ["Escenarios por comparación", "Hasta 8"],
      ["Importación masiva de nodos", "Incluida"],
      ["Permisos y versiones en equipo", "Incluidos"],
      ["Múltiples organizaciones", "No incluido"],
      ["Capacitación personalizada", "No incluida"],
      ["Soporte", "Prioritario"]
    ],
    location: "plan_profesional",
    cta: "Solicitar demo"
  },
  {
    name: "Corporativo",
    description: "Empresas de energía con distintas áreas y organizaciones",
    features: [
      ["Usuarios", "A medida"],
      ["Proyectos activos", "A medida"],
      ["Escenarios por comparación", "Hasta 8"],
      ["Importación masiva de nodos", "Incluida"],
      ["Permisos y versiones en equipo", "Incluidos"],
      ["Múltiples organizaciones", "Incluidas"],
      ["Capacitación personalizada", "Incluida"],
      ["Soporte", "Personalizado"]
    ],
    location: "plan_corporativo",
    cta: "Contactar ventas"
  }
] as const;

export const questions = [
  ["¿Qué es EnerScope?", "Es una plataforma para modelar la cadena de valor del gas natural licuado (GNL), simular su operación y comparar alternativas de inversión."],
  ["¿Qué instalaciones puedo representar?", "Podés conectar pozos, redes de recolección, plantas de tratamiento, gasoductos, interconexiones, compresoras, plantas de licuefacción en tierra, unidades flotantes (FLNG), terminales portuarias, buques metaneros y nodos de consumo interno e industrial."],
  ["¿Puedo importar datos desde Excel?", "Sí. Exportá los nodos a CSV en UTF-8, con comas como separador. El archivo admite hasta 10 MB y 10.000 filas. La importación agrega nodos nuevos y conserva los existentes."],
  ["¿En qué se diferencian una versión y un escenario?", "La versión define la red física y su operación, incluidas las capacidades y el mantenimiento. El escenario establece las condiciones económicas, como inversión, tarifas, gastos e impuestos. Podés configurar hasta 20 escenarios por versión."],
  ["¿Cómo se representa la incertidumbre?", "Las rondas de simulación generan una distribución de resultados. El P50 indica la mediana y la distancia entre P10 y P90 muestra cuánto varían los resultados. Podés repetir las condiciones aleatorias usando la misma semilla."],
  ["¿Qué indicadores económicos puedo consultar?", "El valor actual neto (VAN), la tasa interna de retorno (TIR) cuando se puede calcular, el recupero simple y descontado, los flujos de fondos y la probabilidad de obtener un VAN positivo."],
  ["¿Cuántas alternativas puedo comparar?", "La plataforma permite comparar de 2 a 8 escenarios simulados del mismo proyecto, según el plan. Podés revisar diferencias de valor, ventajas, desventajas y cuellos de botella."],
  ["¿Cómo se organiza el trabajo en equipo?", "Los permisos se asignan por organización, proyecto y versión. Por ejemplo, un editor modifica la cadena, un simulador ejecuta las rondas y un ejecutivo consulta las comparaciones en modo de lectura."],
  ["¿Puedo descargar los resultados?", "Sí. Podés descargar datos en CSV y consultar reportes de flujo de fondos, valores operativos por nodo y comparaciones guardadas."],
  ["¿Qué pasa si cambio un escenario después de simularlo?", "La evaluación guardada conserva sus resultados. Si modificás el escenario, volvé a simularlo para comparar los nuevos supuestos. Al consultar una simulación anterior, la plataforma te avisa del cambio."]
] as const;

export const team = [
  [
    "franco-pasqualino.jpg",
    "Franco Nehuen Pasqualino",
    "Project Manager"
  ],
  [
    "theo-dyzenchauz.jpg",
    "Theo Dyzenchauz",
    "Scrum Master"
  ],
  [
    "camila-sanchez.jpg",
    "Camila Agustina Sánchez",
    "Desarrolladora full stack"
  ],
  [
    "lucas-thier.png",
    "Lucas Thier",
    "Desarrollador full stack"
  ],
  [
    "julian-lopez.jpg",
    "Julián López",
    "Analista funcional"
  ]
] as const;

package org.enerscope.scenario.service;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.*;
import java.util.regex.Pattern;
import com.fasterxml.jackson.databind.JsonNode;
import org.enerscope.economic.model.configuration.EconomicConfiguration;
import org.enerscope.economic.model.configuration.EconomicRule;
import org.enerscope.economic.model.enums.Direction;
import org.enerscope.node.model.BaseNode;
import org.enerscope.scenario.dto.ReadinessIssue;

/**
 * The single source of truth for what a scenario's economic configuration still needs before it can be simulated.
 * Pure functions: no repository, no transaction. Used when saving (to report every missing item), when listing
 * scenarios ({@code ready}), and when simulating (400 {@code SCENARIO_INCOMPLETE}).
 *
 * <p>Rules that block ({@code ERROR}): at least one income rule; every node a rule uses must operate within the
 * horizon (useful life above zero and start-up not after the horizon's last day). Rules that only inform
 * ({@code WARNING}): no expense rule; no investment asset.
 *
 * <p>The node rules are {@link ReadinessIssue.FixIn#NODE}: they are corrected on the node, so they never keep a save as
 * the draft ({@link #configurationReady}); they still block the simulation ({@link #ready}). Every other item is
 * {@link ReadinessIssue.FixIn#CONFIGURATION}.
 *
 * <p>{@link #draftFields} mirrors the simple editor's field checks ({@code validateDraft} in
 * {@code frontend/src/utils/economicDraft.ts}); the messages are the same, so the screen and the API agree.
 */
public final class ScenarioReadinessRules {

    public static final String GENERAL = "General", INVESTMENT = "Inversion", INCOME = "Ingresos",
            EXPENSES = "Costos", TAXES = "Impuestos";
    public static final String DRAFT_PENDING = "Hay un borrador pendiente en Configuración del Escenario.";
    public static final String NO_INCOME = "Agregá al menos un ingreso: sin ingresos el escenario no puede simularse.";
    public static final String NO_EXPENSES = "No cargaste costos: el resultado no descuenta costos operativos.";
    public static final String NO_ASSETS = "No cargaste activos de inversión: el resultado no incluye inversión inicial.";

    private static final Pattern DECIMAL = Pattern.compile("^\\d+(?:[.,]\\d{1,12})?$");
    private static final Pattern INTEGER = Pattern.compile("^\\d+$");
    private static final Pattern DATE = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}$");
    private static final DateTimeFormatter SHOWN_DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private ScenarioReadinessRules() {}

    /** A rule as these checks see it: its section and, for volume rules, its node. */
    record RuleRef(String id, String concept, boolean income, String nodeId) {}

    // ------------------------------------------------------------------ shared rules

    /** The readiness rules on a published (or about to be published) configuration. */
    public static List<ReadinessIssue> configurationRules(EconomicConfiguration configuration, Collection<BaseNode> nodes) {
        if (configuration == null) return List.of();
        var rules = new ArrayList<RuleRef>();
        for (var rule : orEmpty(configuration.adjustments())) rules.add(ref(rule, null));
        for (var profile : orEmpty(configuration.nodeProfiles()))
            for (var rule : orEmpty(profile.rules())) rules.add(ref(rule, profile.nodeId() == null ? null : profile.nodeId().toString()));
        for (var contract : orEmpty(configuration.contracts()))
            if (contract.revenueRule() != null)
                rules.add(ref(contract.revenueRule(), contract.deliveryNodeId() == null ? null : contract.deliveryNodeId().toString()));
        return rules(rules, !orEmpty(configuration.assets()).isEmpty(), configuration.startYear(), configuration.years(), nodes);
    }

    /** The readiness rules on the simple editor's draft (strings as typed). */
    public static List<ReadinessIssue> draftRules(JsonNode draft, Collection<BaseNode> nodes) {
        if (draft == null || !draft.isObject()) return List.of();
        var rules = new ArrayList<RuleRef>();
        for (var row : draft.path("rules")) {
            boolean fixed = "FIXED".equals(row.path("driver").asText());
            String nodeId = row.path("nodeId").asText("");
            rules.add(new RuleRef(row.path("id").asText(), row.path("concept").asText(""),
                    "INCOME".equals(row.path("direction").asText()), fixed || nodeId.isBlank() ? null : nodeId));
        }
        Integer start = integerOrNull(draft.path("startYear").asText(""));
        Integer years = integerOrNull(draft.path("years").asText(""));
        return rules(rules, draft.path("assets").size() > 0, start, years, nodes);
    }

    static List<ReadinessIssue> rules(List<RuleRef> rules, boolean hasAssets, Integer startYear, Integer years,
                                      Collection<BaseNode> nodes) {
        var issues = new ArrayList<ReadinessIssue>();
        if (rules.stream().noneMatch(RuleRef::income)) issues.add(ReadinessIssue.error(INCOME, "rules", NO_INCOME));
        Map<String, BaseNode> byId = new HashMap<>();
        for (var node : nodes == null ? List.<BaseNode>of() : nodes) if (node.getId() != null) byId.put(node.getId().toString(), node);
        Instant horizonEnd = startYear == null || years == null ? null
                : LocalDate.of(startYear + years, 12, 31).plusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant();
        var seen = new HashSet<String>();
        for (var rule : rules) {
            if (rule.nodeId() == null || !seen.add(rule.id())) continue;
            var node = byId.get(rule.nodeId());
            if (node == null) continue; // an unknown node is a structural error, reported by the field/structure checks
            String section = rule.income() ? INCOME : EXPENSES;
            String path = "rules." + rule.id() + ".nodeId";
            String concept = rule.concept() == null || rule.concept().isBlank() ? "Regla sin concepto" : rule.concept();
            if (node.getLifespanInMonths() <= 0) {
                issues.add(ReadinessIssue.nodeError(section, path, concept + ": el nodo «" + node.getName()
                        + "» tiene vida útil 0, así que no opera en el horizonte. Corregí la vida útil en el nodo de la versión."));
            } else if (horizonEnd != null && node.getStartupDate() != null && !node.getStartupDate().isBefore(horizonEnd)) {
                issues.add(ReadinessIssue.nodeError(section, path, concept + ": el nodo «" + node.getName() + "» se pone en marcha el "
                        + SHOWN_DATE.format(node.getStartupDate().atZone(ZoneOffset.UTC)) + ", después del fin del horizonte ("
                        + (startYear + years) + "). Corregí la fecha en el nodo o ampliá el horizonte."));
            }
        }
        if (rules.stream().allMatch(RuleRef::income)) issues.add(ReadinessIssue.warning(EXPENSES, "rules", NO_EXPENSES));
        if (!hasAssets) issues.add(ReadinessIssue.warning(INVESTMENT, "assets", NO_ASSETS));
        return issues;
    }

    // ------------------------------------------------------------------ simple editor fields

    /** Every field the simple editor still needs, one issue per missing value (same messages as the screen). */
    public static List<ReadinessIssue> draftFields(JsonNode d, Collection<BaseNode> nodes) {
        var issues = new LinkedHashSet<ReadinessIssue>();
        if (d == null || !d.isObject()) {
            issues.add(ReadinessIssue.error(GENERAL, "draft", "Completá las secciones económicas pendientes."));
            return List.copyOf(issues);
        }
        String startYear = text(d, "startYear"), yearsText = text(d, "years");
        double start = number(startYear), end = start + number(yearsText);
        if (!integer(startYear, 1900, 9000)) issues.add(ReadinessIssue.error(GENERAL, "startYear", "Ingresá un año de inversión entre 1900 y 9000."));
        if (!integer(yearsText, 1, 100)) issues.add(ReadinessIssue.error(GENERAL, "years", "El horizonte debe tener entre 1 y 100 años."));
        if (!validCurrency(text(d, "currency"))) issues.add(ReadinessIssue.error(GENERAL, "currency", "Elegí una moneda ISO válida."));
        if (!validNumber(text(d, "wacc"), 0, Double.POSITIVE_INFINITY)) issues.add(ReadinessIssue.error(GENERAL, "wacc", "Ingresá un WACC no negativo."));
        if (!label(text(d, "entityName"))) issues.add(ReadinessIssue.error(TAXES, "entityName", "Ingresá el nombre de la entidad (hasta 120 caracteres)."));
        if (!validNumber(text(d, "taxRate"), 0, 100)) issues.add(ReadinessIssue.error(TAXES, "taxRate", "Ingresá una tasa entre 0 y 100 %."));
        Map<String, BaseNode> byId = new HashMap<>();
        for (var node : nodes == null ? List.<BaseNode>of() : nodes) if (node.getId() != null) byId.put(node.getId().toString(), node);
        var concepts = new HashSet<String>();
        for (var a : d.path("assets")) {
            String id = text(a, "id"), concept = text(a, "concept"), name = concept.isEmpty() ? "Activo sin concepto" : concept;
            String prefix = "assets." + id + ".";
            register(issues, concepts, concept, INVESTMENT, prefix + "concept");
            register(issues, concepts, concept + ".depreciation", INVESTMENT, prefix + "concept");
            String cost = text(a, "cost"), residual = text(a, "residual");
            if (!validNumber(cost, 0, Double.POSITIVE_INFINITY) || !validNumber(residual, 0, Double.POSITIVE_INFINITY) || number(residual) > number(cost))
                issues.add(ReadinessIssue.error(INVESTMENT, prefix + "cost", "Revisá el importe y el residual de " + concept + "."));
            if (!integer(text(a, "life"), 1, 1200))
                issues.add(ReadinessIssue.error(INVESTMENT, prefix + "life", name + ": la vida útil debe tener entre 1 y 1200 meses."));
            String purchase = text(a, "purchase"), service = text(a, "service");
            if (!realDate(purchase) || year(purchase) < start || year(purchase) > end)
                issues.add(ReadinessIssue.error(INVESTMENT, prefix + "purchase", name + ": compra y pago deben tener una fecha válida entre "
                        + shown(start) + " y " + shown(end) + "."));
            if (!realDate(service) || service.compareTo(purchase) < 0)
                issues.add(ReadinessIssue.error(INVESTMENT, prefix + "service", name + ": la puesta en servicio debe ser válida e igual o posterior a la compra."));
            String nodeId = text(a, "nodeId");
            if (!nodeId.isEmpty() && !byId.containsKey(nodeId))
                issues.add(ReadinessIssue.error(INVESTMENT, prefix + "nodeId", "Un activo referencia un nodo que ya no existe."));
        }
        var conversions = new HashMap<String, String>();
        for (var r : d.path("rules")) {
            String section = "INCOME".equals(r.path("direction").asText()) ? INCOME : EXPENSES;
            String id = text(r, "id"), concept = text(r, "concept"), prefix = "rules." + id + ".";
            register(issues, concepts, concept, section, prefix + "concept");
            if (!validNumber(text(r, "value"), 0, Double.POSITIVE_INFINITY))
                issues.add(ReadinessIssue.error(section, prefix + "value", "Ingresá un importe o tarifa válido para " + concept + "."));
            String from = text(r, "from"), to = text(r, "to");
            if (!integer(from, start + 1, end) || !integer(to, number(from), end))
                issues.add(ReadinessIssue.error(section, prefix + "from", "Los años de aplicación deben estar dentro del horizonte operativo."));
            String driver = text(r, "driver");
            if (!"FIXED".equals(driver)) {
                String nodeId = text(r, "nodeId");
                BaseNode node = byId.get(nodeId);
                if (node == null) issues.add(ReadinessIssue.error(section, prefix + "nodeId", "Seleccioná un nodo válido."));
                if ("EXPORTED_VOLUME".equals(driver) && (node == null || !"LNG_CAMER".equals(typeOf(node))))
                    issues.add(ReadinessIssue.error(section, prefix + "nodeId", "El volumen exportado requiere un buque del escenario."));
                if ("DISTRIBUTED_VOLUME".equals(driver)) {
                    int seasons = node instanceof org.enerscope.node.model.export.InternalConsumption ? 4 : 1;
                    var tariffs = r.path("tariffs");
                    if (!(node instanceof org.enerscope.node.model.export.InternalConsumption ||
                            node instanceof org.enerscope.node.model.export.IndustrialConsumption) || !tariffs.isArray() || tariffs.size() != seasons)
                        issues.add(ReadinessIssue.error(section, prefix + "tariffs", "Revisá las tarifas del consumo."));
                    else for (var tariff : tariffs)
                        if (!validNumber(text(tariff, "normal"), 0, Double.POSITIVE_INFINITY)
                                || (!text(tariff, "surplus").isEmpty() && !validNumber(text(tariff, "surplus"), 0, Double.POSITIVE_INFINITY)))
                            issues.add(ReadinessIssue.error(section, prefix + "tariffs", "Revisá las tarifas del consumo."));
                }
                String unit = text(r, "unit"), factor = text(r, "factor");
                if (!label(unit) || !validNumber(factor, 0, Double.POSITIVE_INFINITY) || number(factor) <= 0)
                    issues.add(ReadinessIssue.error(section, prefix + "unit", "Completá la unidad y un factor de conversión mayor que cero."));
                String key = nodeId + ":" + driver, value = unit + ":" + number(factor);
                if (conversions.containsKey(key) && !conversions.get(key).equals(value))
                    issues.add(ReadinessIssue.error(section, prefix + "unit", "Las reglas del mismo nodo y volumen deben compartir unidad y conversión."));
                conversions.put(key, value);
            }
        }
        return List.copyOf(issues);
    }

    // ------------------------------------------------------------------ helpers for callers

    public static boolean ready(List<ReadinessIssue> issues) {
        return issues.stream().noneMatch(ReadinessIssue::blocking);
    }

    /**
     * Whether nothing the scenario's configuration itself must fix blocks: the condition to publish a save. Blocking
     * items fixed on a node do not count (they are reported, and they keep the scenario from being simulated).
     */
    public static boolean configurationReady(List<ReadinessIssue> issues) {
        return issues.stream().noneMatch(i -> i.blocking() && !i.fixedOnNode());
    }

    public static List<ReadinessIssue> errors(List<ReadinessIssue> issues) {
        return issues.stream().filter(ReadinessIssue::blocking).toList();
    }

    public static List<ReadinessIssue> warnings(List<ReadinessIssue> issues) {
        return issues.stream().filter(i -> !i.blocking()).toList();
    }

    /** The blocking messages, as the older string lists ({@code errors}, {@code readinessErrors}) carry them. */
    public static List<String> errorMessages(List<ReadinessIssue> issues) {
        return errors(issues).stream().map(ReadinessIssue::message).distinct().toList();
    }

    // ------------------------------------------------------------------ internals

    private static RuleRef ref(EconomicRule rule, String nodeId) {
        return new RuleRef(rule.id(), rule.concept(), rule.direction() == Direction.INCOME, nodeId);
    }

    private static <T> List<T> orEmpty(List<T> values) {
        return values == null ? List.of() : values;
    }

    private static void register(Set<ReadinessIssue> issues, Set<String> concepts, String concept, String section, String path) {
        if (!label(concept)) issues.add(ReadinessIssue.error(section, path, "Cada concepto debe tener entre 1 y 120 caracteres."));
        if (!concepts.add(concept)) issues.add(ReadinessIssue.error(section, path, "Los conceptos deben ser únicos, incluida la depreciación."));
    }

    private static String typeOf(BaseNode node) {
        return node.getType() == null || node.getType().getNodeType() == null ? "" : node.getType().getNodeType().name();
    }

    private static String text(JsonNode node, String field) {
        var value = node.path(field);
        return value.isTextual() ? value.textValue() : value.isMissingNode() || value.isNull() ? "" : value.asText();
    }

    /** Like the screen's {@code Number(value.replace(',', '.'))}: only the first comma is a decimal separator. */
    static double number(String value) {
        if (value == null) return Double.NaN;
        String normalized = value.replaceFirst(",", ".").trim();
        if (normalized.isEmpty()) return 0;
        try {
            return Double.parseDouble(normalized);
        } catch (NumberFormatException e) {
            return Double.NaN;
        }
    }

    private static boolean validNumber(String s, double min, double max) {
        if (s == null || !DECIMAL.matcher(s).matches()) return false;
        double n = number(s);
        return Double.isFinite(n) && n >= min && n <= max;
    }

    private static boolean integer(String s, double min, double max) {
        if (s == null || !INTEGER.matcher(s).matches()) return false;
        double n = number(s);
        return n >= min && n <= max;
    }

    private static Integer integerOrNull(String s) {
        if (s == null || !INTEGER.matcher(s).matches() || s.length() > 6) return null;
        return Integer.parseInt(s);
    }

    private static boolean label(String s) {
        return s != null && !s.trim().isEmpty() && s.length() <= 120;
    }

    private static boolean validCurrency(String code) {
        if (code == null || !code.matches("^[A-Z]{3}$")) return false;
        return Currency.getAvailableCurrencies().stream().anyMatch(c -> c.getCurrencyCode().equals(code));
    }

    private static boolean realDate(String s) {
        if (s == null || !DATE.matcher(s).matches()) return false;
        try {
            return LocalDate.parse(s).toString().equals(s);
        } catch (DateTimeParseException e) {
            return false;
        }
    }

    private static double year(String date) {
        return Double.parseDouble(date.substring(0, 4));
    }

    /** A year as the screen prints it ({@code NaN} when the year is not a number). */
    private static String shown(double value) {
        if (Double.isNaN(value)) return "NaN";
        return value == Math.rint(value) ? String.valueOf((long) value) : String.valueOf(value);
    }
}

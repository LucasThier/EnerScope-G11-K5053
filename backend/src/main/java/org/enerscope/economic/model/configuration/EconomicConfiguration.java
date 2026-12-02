package org.enerscope.economic.model.configuration;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.enerscope.economic.model.enums.*;

/** Version-owned economic aggregate. Rates and ownership are fractions, not percentages. */
public record EconomicConfiguration(int startYear,
                                    int years,
                                    String currency,
                                    BigDecimal wacc,
                                    List<TaxEntity> taxEntities,
                                    Set<String> boundary,
                                    List<NodeEconomicProfile> nodeProfiles,
                                    List<EconomicRule> adjustments,
                                    List<CommercialContract> contracts,
                                    List<CapitalAsset> assets,
                                    List<TaxTreatment> taxTreatments,
                                    List<MetricConversion> conversions, @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_EMPTY)
                                    List<SurplusRoute> surplusRoutes) {
    public record SurplusRoute(UUID plantId, UUID consumptionId, float normalQuota) {}
    public EconomicConfiguration { surplusRoutes = surplusRoutes == null ? List.of() : List.copyOf(surplusRoutes); }
    public EconomicConfiguration(int startYear,
                                    int years,
                                    String currency,
                                    BigDecimal wacc,
                                    List<TaxEntity> taxEntities,
                                    Set<String> boundary,
                                    List<NodeEconomicProfile> nodeProfiles,
                                    List<EconomicRule> adjustments,
                                    List<CommercialContract> contracts,
                                    List<CapitalAsset> assets,
                                    List<TaxTreatment> taxTreatments,
                                    List<MetricConversion> conversions) {
        this(startYear, years, currency, wacc, taxEntities, boundary, nodeProfiles, adjustments, contracts, assets, taxTreatments, conversions, List.of());
    }
}

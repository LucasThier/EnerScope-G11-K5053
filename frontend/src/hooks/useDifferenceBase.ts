import { useCallback, useState } from 'react';
import type { ComparisonMetric, ComparisonResult } from '../types/comparison';
import {
  BEST_OF_EACH,
  differenceBaseOptions,
  differencesAgainst,
  metricRow,
  resolveDifferenceBase,
  type Difference,
  type DifferenceBase,
} from '../utils/comparison';

/**
 * «Diferencias contra» of a comparison result: screen state, never saved. It starts at the best of each indicator; a base
 * that is not one of the result's scenarios reads as that start. Not mounted yet: the selector arrives with the ranking
 * and the indicators that use it.
 */
export function useDifferenceBase(result: Pick<ComparisonResult, 'scenarios' | 'metrics'>) {
  const [chosen, setBase] = useState<DifferenceBase>(BEST_OF_EACH);
  const base = resolveDifferenceBase(result, chosen);
  const differencesOf = useCallback((metric: ComparisonMetric): Difference[] => {
    const row = metricRow(result, metric);
    return row ? differencesAgainst(row, base) : [];
  }, [result, base]);
  return { base, setBase, options: differenceBaseOptions(result), differencesOf };
}

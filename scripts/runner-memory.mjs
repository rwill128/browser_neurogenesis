import { constants, PerformanceObserver } from 'node:perf_hooks';
import { getHeapStatistics } from 'node:v8';

// Observe the isolate running the world. A single large allocation or minor
// collection says little about how much space the live world needs.
export function watchRunnerMemory({ read = getHeapStatistics, Observer = PerformanceObserver } = {}) {
  let low = false, confirmed = false;
  const observer = new Observer(list => {
    // Events can be batched. Only one heap reading is available per delivery.
    if (!list.getEntries().some(e => e.detail.kind === constants.NODE_PERFORMANCE_GC_MAJOR)) return;
    const { total_available_size, heap_size_limit } = read();
    confirmed = low && total_available_size <= heap_size_limit * 0.20;
    low = total_available_size <= heap_size_limit * 0.25;
  });
  observer.observe({ entryTypes: ['gc'] });

  return {
    check() {
      if (!low) return;
      const { total_available_size, heap_size_limit, used_heap_size } = read();
      if (total_available_size > heap_size_limit * 0.25) low = confirmed = false;
      if (!confirmed || total_available_size > heap_size_limit * 0.20) return;
      return {
        reason: 'heap-headroom', heapLimitBytes: heap_size_limit,
        heapAvailableBytes: total_available_size, heapUsedBytes: used_heap_size,
        resumeHint: 'Check available RAM. Resume with --resume and a larger Node --max-old-space-size before the script name.',
      };
    },
    close: () => observer.disconnect(),
  };
}

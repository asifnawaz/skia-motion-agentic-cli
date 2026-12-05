#include "track_kernel.h"

// Internal bridge: JS owns and bounds the immutable track data and output arena.
extern "C" void sample(const double* keys, const unsigned* offsets, unsigned count,
                       double time_ms, double* output) {
  for (unsigned i = 0; i < count; ++i) {
    output[i] = skac::detail::track(keys + 3ull * offsets[i],
                                  offsets[i + 1] - offsets[i], time_ms);
  }
}

#pragma once

#include <cstddef>
#include <vector>

namespace skac {
// Triples per key: [time ms, value, easing code]. Offsets are in keys, not doubles.
// The sampler owns an immutable copy and is safe to call in different worklet runtimes.
class TrackSampler final {
 public:
  TrackSampler(std::vector<double> keys, std::vector<unsigned> offsets);
  std::size_t size() const noexcept { return offsets_.empty() ? 0 : offsets_.size() - 1; }
  // Caller-owned output; returns false without writing if the buffer is invalid.
  // Sampling allocates nothing and never retains the buffer.
  [[nodiscard]] bool sample(double timeMs, double* output, std::size_t outputCount) const noexcept;
 private:
  std::vector<double> keys_;
  std::vector<unsigned> offsets_;
};
}  // namespace skac

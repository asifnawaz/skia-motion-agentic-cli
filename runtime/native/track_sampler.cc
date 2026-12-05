#include "track_sampler.h"
#include <cmath>
#include "track_kernel.h"
#include <stdexcept>
#include <utility>
namespace skac {
TrackSampler::TrackSampler(std::vector<double> keys, std::vector<unsigned> offsets)
    : keys_(std::move(keys)), offsets_(std::move(offsets)) {
  const auto keyCount = keys_.size() / 3;
  if (offsets_.empty() || offsets_.front() != 0 ||
      keys_.size() % 3 != 0 || offsets_.back() != keyCount)
    throw std::invalid_argument("invalid track offsets");
  for (std::size_t i = 1; i < offsets_.size(); ++i) {
    if (offsets_[i - 1] >= offsets_[i] || offsets_[i] > keyCount)
      throw std::invalid_argument("empty, unordered, or out-of-range track");
    for (std::size_t k = offsets_[i - 1]; k < offsets_[i]; ++k) {
      const auto j = 3 * k;
      const auto t = keys_[j], v = keys_[j + 1], e = keys_[j + 2];
      if (!std::isfinite(t) || !std::isfinite(v) || !(e >= 0 && e <= 4) || std::trunc(e) != e ||
          (k > offsets_[i - 1] && !(keys_[j - 3] < t)))
        throw std::invalid_argument("invalid time, value, easing, or key order");
    }
  }
}
bool TrackSampler::sample(double ms, double* out, std::size_t outCount) const noexcept {
  const auto count = size();
  if (outCount < count || (!out && count != 0)) return false;
  for (std::size_t i = 0; i < count; ++i)
    out[i] = detail::track(keys_.data() + 3ull * offsets_[i], offsets_[i + 1] - offsets_[i], ms);
  return true;
}
}  // namespace skac

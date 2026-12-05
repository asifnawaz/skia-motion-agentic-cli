#include "../../runtime/native/track_sampler.h"
#include <cmath>
#include <cstdio>
#include <stdexcept>

int main() {
  const skac::TrackSampler sampler({0, 4, 0, 100, 14, 0, 0, 3, 0, 90, 13, 4,
    0, 0, 0, 100, 10, 3}, {0, 2, 4, 6});
  double out[3];
  if (!sampler.sample(50, out, 3)) return 5;
  if (out[0] != 9 || out[1] != 3 || std::abs(out[2]-5.95970703874455) > 1e-8) {
    std::fprintf(stderr, "unexpected midpoint: %.12f %.12f %.12f\n", out[0], out[1], out[2]);
    return 1;
  }
  if (!sampler.sample(90, out, 3)) return 5;
  if (out[0] != 13 || out[1] != 13) return 2;
  if (!sampler.sample(120, out, 3)) return 5;
  if (out[0] != 14 || out[1] != 13 || out[2] != 10) return 3;
  try {
    skac::TrackSampler invalid({0, 0, 0, 0, 1, 4}, {0, 2});
    return 4;
  } catch (const std::invalid_argument&) {}
  try {
    skac::TrackSampler invalid({0, 1, 0, 1, 2, 0}, {0, 3, 2});
    return 6;
  } catch (const std::invalid_argument&) {}
  double sentinel = 42;
  if (sampler.sample(50, &sentinel, 1) || sentinel != 42 || sampler.sample(50, nullptr, 3)) return 7;
  const skac::TrackSampler empty({}, {0});
  if (!empty.sample(0, nullptr, 0)) return 8;
  std::puts("Native track sampler smoke passed");
}

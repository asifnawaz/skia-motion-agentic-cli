#include "track_sampler.h"
#include <cmath>
#include <algorithm>
#include <stdexcept>
#include <utility>
namespace skac {
namespace {
struct Curve { double ax,bx,cx,ay,by,cy; constexpr Curve(double x1,double y1,double x2,double y2)
  : ax(1-3*x1-(3*(x2-x1)-3*x1)),bx(3*(x2-x1)-3*x1),cx(3*x1),
    ay(1-3*y1-(3*(y2-y1)-3*y1)),by(3*(y2-y1)-3*y1),cy(3*y1) {} };
// Same coefficients, operation ordering, and early stops as the TS bezier reference.
constexpr Curve curves[]={{.55,0,1,.45},{.23,1,.32,1},{.77,0,.175,1}};
double bend(int tag,double p) {
  if(tag<1 || tag>3) return p;
  if(p<=0) return 0;
  if(p>=1) return 1;
  const auto& c=curves[tag-1]; double s=p;
  for(int k=0;k<8;k++){
    const double error=((c.ax*s+c.bx)*s+c.cx)*s-p;
    const double d=(3*c.ax*s+2*c.bx)*s+c.cx;
    if(std::abs(error)<1e-6||std::abs(d)<1e-6) break;
    s-=error/d;
  }
  s=std::clamp(s,0.0,1.0);
  return ((c.ay*s+c.by)*s+c.cy)*s;
}
double track(const double* p,std::size_t len,double t) {
  if(t<=p[0]) return p[1];
  std::size_t lo=1, hi=len-1;
  if(!(t<=p[hi*3])) return p[hi*3+1];
  while(lo<hi){ const auto m=lo+(hi-lo)/2;if(t<=p[m*3]) hi=m;else lo=m+1; }
  const double *b=p+3*lo,*a=b-3;
  const int tag=(int)b[2];
  if(tag==4) return t<b[0]?a[1]:b[1];
  const double x=(t-a[0])/(b[0]-a[0]);
  return a[1]+(b[1]-a[1])*bend(tag,x);
}
}  // namespace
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
    out[i] = track(keys_.data() + 3ull * offsets_[i], offsets_[i + 1] - offsets_[i], ms);
  return true;
}
}  // namespace skac

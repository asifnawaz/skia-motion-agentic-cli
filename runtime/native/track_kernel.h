#pragma once

// Portable C++ sampling math shared by the native and WebAssembly bridges.
namespace skac::detail {
struct Curve { double ax,bx,cx,ay,by,cy; constexpr Curve(double x1,double y1,double x2,double y2)
  : ax(1-3*x1-(3*(x2-x1)-3*x1)),bx(3*(x2-x1)-3*x1),cx(3*x1),
    ay(1-3*y1-(3*(y2-y1)-3*y1)),by(3*(y2-y1)-3*y1),cy(3*y1) {} };
// Same coefficients, operation ordering, and early stops as the TS bezier reference.
inline constexpr Curve curves[]={{.55,0,1,.45},{.23,1,.32,1},{.77,0,.175,1}};
inline double bend(int tag,double p) {
  if(tag<1 || tag>3) return p;
  if(p<=0) return 0;
  if(p>=1) return 1;
  const auto& c=curves[tag-1]; double s=p;
  for(int k=0;k<8;k++){
    const double error=((c.ax*s+c.bx)*s+c.cx)*s-p;
    const double d=(3*c.ax*s+2*c.bx)*s+c.cx;
    if((error < 0 ? -error : error)<1e-6||(d < 0 ? -d : d)<1e-6) break;
    s-=error/d;
  }
  s=s < 0 ? 0 : s > 1 ? 1 : s;
  return ((c.ay*s+c.by)*s+c.cy)*s;
}
inline double track(const double* p,decltype(sizeof(0)) len,double t) {
  if(t<=p[0]) return p[1];
  decltype(sizeof(0)) lo=1, hi=len-1;
  if(!(t<=p[hi*3])) return p[hi*3+1];
  while(lo<hi){ const auto m=lo+(hi-lo)/2;if(t<=p[m*3]) hi=m;else lo=m+1; }
  const double *b=p+3*lo,*a=b-3;
  const int tag=(int)b[2];
  if(tag==4) return t<b[0]?a[1]:b[1];
  const double x=(t-a[0])/(b[0]-a[0]);
  return a[1]+(b[1]-a[1])*bend(tag,x);
}
}  // namespace

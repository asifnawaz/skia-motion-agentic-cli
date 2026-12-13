#include "frame-cursor.h"
#include <cassert>
#include <cmath>
#include <limits>
using skac::qa::FrameCursor;
int main(){
 FrameCursor c;
 assert(!c.pending(0,0,true));
 assert(c.start(1,1'000'000,20000,20100));
 assert(!c.pending(999'999,0,true));
 assert(!c.pending(1'000'000,2,true));
 assert(!c.pending(1'000'000,0,false));
 auto first=c.pending(1'000'000,0,true);
 assert(first&&first->ordinal==0&&first->mediaMs==20000);
 assert(c.commit(*first));
 assert(!c.pending(34'333'333,1,true));
 auto next=c.pending(34'333'334,1,true);
 assert(next&&next->ordinal==1&&std::abs(next->mediaMs-20033.33333333)<1e-6);
 assert(c.start(2,1000,4500,4601));
 assert(!c.commit(*next)); // abandoned by seek
 c.stop(1); // obsolete stop doesn't kill the new generation
 assert(c.commit(*c.pending(1000,0,true)));
 auto catchup=c.pending(99'001'000,0,true);
 assert(catchup&&catchup->ordinal==2); // latest target; don't queue outdated poses
 assert(c.commit(*catchup));
 auto end=c.pending(std::numeric_limits<int64_t>::max(),0,true);
 assert(end&&end->ordinal==-1&&end->mediaMs==4601);
 assert(c.commit(*end));
 assert(!c.pending(200'000'000,0,true));
 assert(!c.start(2,1000,0,90)); // no duplicate generation
 assert(!c.start(3,1000,100,0));
 assert(c.start(3,1000,100,100));
 assert(c.pending(1000,0,true)->mediaMs==100);
}

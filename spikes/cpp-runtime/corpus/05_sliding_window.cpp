#include <bits/stdc++.h>
using namespace std;
class Solution {
public:
    int lengthOfLongestSubstring(string s) {
        array<int, 256> last; last.fill(-1);
        int best = 0, l = 0;
        for (int r = 0; r < (int)s.size(); r++) {
            unsigned char c = s[r];
            if (last[c] >= l) l = last[c] + 1;
            last[c] = r;
            best = max(best, r - l + 1);
        }
        return best;
    }
};
int main() {
    for (string s : {"abcabcbb", "bbbbb", "pwwkew", ""}) cout << Solution().lengthOfLongestSubstring(s) << ' ';
    cout << '\n';
}

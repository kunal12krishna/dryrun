# expected: n
# constraints:
# 0 <= s.length <= 5 * 10^4
# s consists of lowercase English letters.
class Solution:
    def lengthOfLongestSubstring(self, s: str) -> int:
        last = {}
        best = l = 0
        for r, c in enumerate(s):
            if last.get(c, -1) >= l:
                l = last[c] + 1
            last[c] = r
            best = max(best, r - l + 1)
        return best

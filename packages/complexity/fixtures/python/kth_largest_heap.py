# expected: n log n
# accept: n
# note: k grows with n here (k = n/2), so heap operations cost log n each
# constraints:
# 1 <= k <= nums.length <= 10^5
class Solution:
    def findKthLargest(self, nums: List[int], k: int) -> int:
        h = []
        for x in nums:
            heappush(h, x)
            if len(h) > k:
                heappop(h)
        return h[0]

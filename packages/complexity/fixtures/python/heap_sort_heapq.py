# expected: n log n
# constraints:
# 1 <= nums.length <= 5 * 10^4
def heap_sort(nums: List[int]) -> List[int]:
    h = []
    for x in nums:
        heappush(h, x)
    return [heappop(h) for _ in range(len(h))]

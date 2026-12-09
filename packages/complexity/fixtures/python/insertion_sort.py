# expected: n^2
# note: O(n) on sorted input, O(n^2) on reversed input; needs worst-shape probing
# constraints:
# 1 <= nums.length <= 3000
def insertion_sort(nums: List[int]) -> List[int]:
    a = list(nums)
    for i in range(1, len(a)):
        x, j = a[i], i - 1
        while j >= 0 and a[j] > x:
            a[j + 1] = a[j]
            j -= 1
        a[j + 1] = x
    return a

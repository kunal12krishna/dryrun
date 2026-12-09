# expected: n^2
# note: n log n on random input, n^2 on sorted input
# constraints:
# 1 <= nums.length <= 3000
def quicksort(nums: List[int]) -> List[int]:
    a = list(nums)
    stack = [(0, len(a) - 1)]
    while stack:
        lo, hi = stack.pop()
        if lo >= hi:
            continue
        pivot, i = a[lo], lo
        for j in range(lo + 1, hi + 1):
            if a[j] < pivot:
                i += 1
                a[i], a[j] = a[j], a[i]
        a[lo], a[i] = a[i], a[lo]
        stack.append((lo, i - 1))
        stack.append((i + 1, hi))
    return a

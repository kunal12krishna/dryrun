import type { Language } from '@dryrun/core';

/**
 * Built-in samples. Statements are short paraphrases in our own words (not LeetCode's text),
 * with LeetCode's real signatures and constraints. Each sample demonstrates a feature.
 */
export interface Sample {
  id: string;
  title: string;
  /** What it demonstrates, shown in the picker. */
  shows: string;
  problem: string;
  code: Partial<Record<Language, string>>;
}

export const SAMPLES: Sample[] = [
  {
    id: 'sort-bubble',
    title: 'Sort an Array (LeetCode 912), bubble sort',
    shows: 'An O(n²) solution where the constraints need O(n log n)',
    problem: `Sort an Array
Return the array nums sorted in ascending order. Built-in sorting isn't allowed.

Example 1:
Input: nums = [5,2,3,1]
Output: [1,2,3,5]

Example 2:
Input: nums = [5,1,1,2,0,0]
Output: [0,0,1,1,2,5]

Constraints:
1 <= nums.length <= 5 * 10^4
-5 * 10^4 <= nums[i] <= 5 * 10^4`,
    code: {
      python: `class Solution:
    def sortArray(self, nums: List[int]) -> List[int]:
        n = len(nums)
        for i in range(n):
            for j in range(n - 1 - i):
                if nums[j] > nums[j + 1]:
                    nums[j], nums[j + 1] = nums[j + 1], nums[j]
        return nums
`,
    },
  },
  {
    id: 'two-sum',
    title: 'Two Sum (LeetCode 1), hash map',
    shows: 'A linear-time solution that fits the budget',
    problem: `Two Sum
Given nums and target, return the indices of the two numbers that add up to target. Exactly one answer exists, and the same element can't be used twice.

Example 1:
Input: nums = [2,7,11,15], target = 9
Output: [0,1]

Example 2:
Input: nums = [3,2,4], target = 6
Output: [1,2]

Example 3:
Input: nums = [3,3], target = 6
Output: [0,1]

Constraints:
2 <= nums.length <= 10^4
-10^9 <= nums[i] <= 10^9
-10^9 <= target <= 10^9
Only one valid answer exists.`,
    code: {
      python: `class Solution:
    def twoSum(self, nums: List[int], target: int) -> List[int]:
        seen = {}
        for i, x in enumerate(nums):
            if target - x in seen:
                return [seen[target - x], i]
            seen[x] = i
        return []
`,
    },
  },
  {
    id: 'longest-substring',
    title: 'Longest Substring Without Repeating Characters (LeetCode 3), sliding window',
    shows: 'Two pointers that only move forward: O(n)',
    problem: `Longest Substring Without Repeating Characters
Return the length of the longest substring of s with no repeated characters.

Example 1:
Input: s = "abcabcbb"
Output: 3

Example 2:
Input: s = "bbbbb"
Output: 1

Example 3:
Input: s = "pwwkew"
Output: 3

Constraints:
0 <= s.length <= 5 * 10^4
s consists of English letters, digits, symbols and spaces.`,
    code: {
      python: `class Solution:
    def lengthOfLongestSubstring(self, s: str) -> int:
        last = {}
        best = left = 0
        for right, c in enumerate(s):
            if last.get(c, -1) >= left:
                left = last[c] + 1
            last[c] = right
            best = max(best, right - left + 1)
        return best
`,
    },
  },
  {
    id: 'climbing-stairs',
    title: 'Climbing Stairs (LeetCode 70), memoised recursion',
    shows: 'Recursion with @cache: linear instead of exponential',
    problem: `Climbing Stairs
You climb a staircase of n steps, taking 1 or 2 steps at a time. In how many distinct ways can you reach the top?

Example 1:
Input: n = 2
Output: 2

Example 2:
Input: n = 3
Output: 3

Constraints:
1 <= n <= 45`,
    code: {
      python: `class Solution:
    def climbStairs(self, n: int) -> int:
        @cache
        def ways(i: int) -> int:
            if i <= 1:
                return 1
            return ways(i - 1) + ways(i - 2)
        return ways(n)
`,
    },
  },
  {
    id: 'max-depth',
    title: 'Maximum Depth of Binary Tree (LeetCode 104), recursive DFS',
    shows: "Deep recursion: the analysis stops at Python's recursion limit and says so",
    problem: `Maximum Depth of Binary Tree
Return the number of nodes on the longest path from the root down to a leaf.

Example 1:
Input: root = [3,9,20,null,null,15,7]
Output: 3

Example 2:
Input: root = [1,null,2]
Output: 2

Constraints:
The number of nodes in the tree is in the range [0, 10^4].
-100 <= Node.val <= 100`,
    code: {
      python: `class Solution:
    def maxDepth(self, root: Optional[TreeNode]) -> int:
        if not root:
            return 0
        return 1 + max(self.maxDepth(root.left), self.maxDepth(root.right))
`,
    },
  },
];

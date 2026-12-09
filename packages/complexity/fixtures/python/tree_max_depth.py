# expected: n
# note: recursive; line-shaped trees hit Python's default recursion limit
# constraints:
# The number of nodes in the tree is in the range [0, 10^4].
class Solution:
    def maxDepth(self, root: Optional[TreeNode]) -> int:
        if not root:
            return 0
        return 1 + max(self.maxDepth(root.left), self.maxDepth(root.right))

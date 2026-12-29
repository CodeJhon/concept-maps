---
understood: false
---
## What

Warp divergence happens when the [[Thread|threads]] of one [[Warp]] take different paths at a [[Branch]].

## How

The warp can run only one path at a time. It runs the first path with the threads that took the other path switched off, then runs the second path with the first group switched off. The warp's time becomes the sum of both paths, and the switched-off threads sit idle.

## Test question

In a warp of 32 threads, 16 threads take the if path, which takes 10 time units, and 16 take the else path, which takes 20. How long does the warp spend on the branch?

Answer: 30 time units, because the two paths run one after the other.

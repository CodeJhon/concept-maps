---
understood: false
---
## What

A GPU (graphics processing unit) is a [[Processor]] built to do thousands of simple calculations at the same time.

## How

It has many small cores instead of a few large ones, so it is fast when a job splits into many similar pieces that do not depend on each other.

## Test question

Which job suits a GPU better: adding 1 to each of a million numbers, or a long calculation where each step needs the result of the step before?

Answer: Adding 1 to each number, because the million additions are independent and can run at the same time.

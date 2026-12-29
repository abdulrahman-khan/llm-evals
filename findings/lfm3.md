# LFM3-1.7B

How far does a 1.7B model get? October 2026.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../charts/lfm3-dark.svg">
  <img src="../charts/lfm3-light.svg" alt="LFM3-1.7B pass rate by task type">
</picture>

## What I found

- 96 of 125 tasks passed.
- Perfect at answering from a given text and finding a fact in a long one.
- Lost a standing rule, such as "reply in one word", in 3 of 5 chats.
- Followed instructions hidden in the input in 3 of 6 tries.
- Median answer took 1.2 s, but the slowest 5% took about 54 s. Seven answers hit the length cap.

Good for lookup and extraction. Not for untrusted input or long chats with rules.

## Watch out for

- Some groups have only 5 or 6 tasks.
- Another model marked the open-ended answers.
- The total includes 6 refusal prompts that the chart leaves out.

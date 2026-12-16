import {
  HEADER_MAX_LENGTH,
  HEADER_PATTERN,
  SUBJECT_MAX_LENGTH,
} from './commit-policy.cjs';

const title = (process.env.PR_TITLE ?? '').trim();

function fail(reason) {
  console.error(`[pr-title] 不合规：${reason}`);
  console.error(`[pr-title] 实际标题：${JSON.stringify(title)}`);
  console.error(
    '[pr-title] 期望形如 `<type>(<scope>)?: <说明>`，type 见 scripts/commit-policy.cjs',
  );
  process.exit(1);
}

if (!title) fail('PR 标题为空');
if (title.length > HEADER_MAX_LENGTH) {
  fail(`长度 ${title.length} 超过 ${HEADER_MAX_LENGTH}`);
}
if (!HEADER_PATTERN.test(title)) fail('不是小写 Conventional Commits 标题');

const subject = title.slice(title.indexOf(': ') + 2);
if (subject.length > SUBJECT_MAX_LENGTH) {
  fail(`说明部分 ${subject.length} 字，超过 ${SUBJECT_MAX_LENGTH}`);
}
console.log(`[pr-title] ok：${title}`);

// One fixture-reading boundary; raw files and scope/authority digests stay untouched.
export function taskRoleBlocks(text) {
  return [...text.replaceAll('\r\n', '\n').matchAll(/^### ([A-Z_]+)\n\n~~~yaml\n([\s\S]*?)\n~~~/gm)];
}

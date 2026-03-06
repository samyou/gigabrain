export function writeStdout(text: string): void {
  process.stdout.write(text);
}

export function writeLine(text = ""): void {
  process.stdout.write(`${text}\n`);
}

/**
 * Wrap rendered HTML body in a full document shell.
 * If css is provided, inject it as a <style> tag.
 */
export function htmlShell(bodyHtml: string, css?: string): string {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
${css ? `<style>${css}</style>` : ""}
</head>
<body>
${bodyHtml}
</body>
</html>`;
}

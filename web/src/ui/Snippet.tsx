/** A search snippet whose [bracketed] words are the matches: shown as a neutral marker stroke. */
export function Snippet({ text }: { text: string }) {
  const clean = text
    .replace(/<!--.*?-->/g, " ")
    .replace(/(^|\s)#{1,6}\s/g, "$1")
    .replace(/\]\((?:https?:\/\/)?[^)\s]*\)/g, "]")
    .replace(/\s{2,}/g, " ");
  const parts = clean.split(/(\[[^\]]*\])/g);
  return (
    <>
      {parts.map((part, index) =>
        part.startsWith("[") && part.endsWith("]") ? (
          <mark key={index} className="marker bg-transparent text-inherit" style={{ ["--mark" as string]: "#9a9a9a" }}>
            {part.slice(1, -1)}
          </mark>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

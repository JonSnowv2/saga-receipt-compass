export const pageHead = (title: string, description: string) => ({
  meta: [
    { title: `${title} · TERMEN` },
    { name: "description", content: description },
    { property: "og:title", content: `${title} · TERMEN` },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ],
});

export default function activate({ React }) {
  function Notes() {
    const [text, setText] = React.useState("");
    return React.createElement("textarea", {
      value: text,
      onChange: (event) => setText(event.target.value),
      placeholder: "Temporary notes for this tab",
      "aria-label": "Temporary notes",
      rows: 6,
      style: { width: "100%", padding: "12px", border: "1px solid currentColor" },
    });
  }
  return {
    id: "project-notes",
    contribute: {
      toolsTabs: [{ id: "notes", label: "Notes", hashSegment: "project-notes", Component: Notes }],
    },
  };
}

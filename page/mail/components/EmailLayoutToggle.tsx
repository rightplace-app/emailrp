// Switches the mailbox between the reading list and the table. It is the first
// control of the search bar in both, so it stays under the pointer when the
// view changes. The buttons follow the Task Applet's view switcher.
import { useAtom } from "jotai";
import { Mail, Table2 } from "lucide-react";
import { emailLayoutAtom, type EmailLayout } from "../stores/emailAtoms";

const OPTIONS: { layout: EmailLayout; label: string; Icon: typeof Mail }[] = [
  { layout: "list", label: "Email view", Icon: Mail },
  { layout: "table", label: "Table view", Icon: Table2 },
];

export default function EmailLayoutToggle() {
  const [current, setLayout] = useAtom(emailLayoutAtom);
  return (
    <div role="group" aria-label="View" className="comp-email-layout-toggle flex shrink-0 rounded-md bg-foreground/[0.05] p-0.5 gap-0.5">
      {OPTIONS.map(({ layout, label, Icon }) => {
        const active = layout === current;
        return (
          <button
            key={layout}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={active}
            onClick={() => setLayout(layout)}
            className={`comp-email-layout-toggle__button flex h-5 w-6 items-center justify-center rounded ${
              active ? "bg-background shadow-sm text-foreground" : "text-foreground/70 hover:text-foreground"
            }`}
          >
            <Icon size={13} />
          </button>
        );
      })}
    </div>
  );
}

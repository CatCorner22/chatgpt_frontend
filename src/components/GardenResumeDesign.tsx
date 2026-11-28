import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useHostedSession } from "./HostedBoundary";
import {
  matchesSavedDesign,
  readSavedDesign,
  requestSavedDesign,
  watchSavedDesign,
} from "@/lib/saved-design-resume";

export function GardenResumeDesign() {
  const [saved, setSaved] = useState<ReturnType<typeof readSavedDesign>>(null);
  const [issue, setIssue] = useState("");
  const navigate = useNavigate();
  const session = useHostedSession();
  useEffect(() => {
    const refresh = () => setSaved(readSavedDesign());
    refresh();
    return watchSavedDesign(refresh);
  }, [session]);

  if (!saved && !issue) return null;
  return (
    <div className="garden-resume">
      {saved && (
        <button
          type="button"
          className="garden-text-action"
          aria-describedby="garden-resume-status"
          onClick={async () => {
            const current = readSavedDesign();
            if (!matchesSavedDesign(saved, current)) {
              setSaved(current);
              setIssue("Your saved design changed. Check My designs to find the version you want.");
              return;
            }
            setIssue("");
            try {
              await navigate({
                to: "/",
                search: { view: "studio" },
                state: requestSavedDesign(saved),
              });
            } catch {
              setIssue("The studio couldn’t open. You can find this design in My designs.");
            }
          }}
        >
          <span>Resume {saved.title}</span> <ArrowRight size={16} aria-hidden="true" />
        </button>
      )}
      {saved && <p id="garden-resume-status">Saved in this browser · {saved.detail}</p>}
      {issue && <p role="status">{issue}</p>}
    </div>
  );
}

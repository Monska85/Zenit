// SPDX-License-Identifier: GPL-3.0-or-later

// The star dome generator's page (docs/web/dome-generator-v1.md#the-page): a second entry of the web app's build,
// never in the board's web image.

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./dome.css";
import { i18n } from "./i18n";
import { startLanguage } from "../../lib/language";
import { startTheme } from "../../lib/theme";
import { ErrorBoundary } from "../../ui/components/error-boundary";
import { FramedNotice } from "../../ui/views/framed-notice";
import { DomePage } from "./page";

/** Whether another page shows this one inside a frame (a site cannot send `frame-ancestors` from a static host). */
function framed(): boolean {
  try {
    return window.top !== window.self;
  } catch {
    return true;
  }
}

startTheme();

const root = document.getElementById("root");
if (!root) throw new Error("no #root element");

void startLanguage().finally(() => {
  if (framed()) {
    createRoot(root).render(<FramedNotice />);
  } else {
    createRoot(root).render(
      <StrictMode>
        <ErrorBoundary text={() => i18n.t("dome:failure")}>
          <DomePage />
        </ErrorBoundary>
      </StrictMode>,
    );
  }
});

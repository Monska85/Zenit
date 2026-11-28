// SPDX-License-Identifier: GPL-3.0-or-later

import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { keepsWifi, resetMode } from "../../device/reset";
import type { FirmwareManifest } from "../../release/manifest";
import { useBoard } from "../board-context";
import { Banner } from "../components/banner";
import { Button } from "../components/button";
import { Card, CardTitle } from "../components/card";
import { ConfirmDialog } from "../components/confirm-dialog";
import type { Route } from "../route";
import { FirmwareInstall } from "../views/firmware-install";

/** Reset to defaults: what it offers depends on the board and the connection (see `resetMode`). Left out while not connected. */
function ResetPart() {
  const { t } = useTranslation("device");
  const { board, session } = useBoard();
  const [open, setOpen] = useState(false);
  const [forget, setForget] = useState(false);
  const checkId = useId();
  if (board.phase !== "connected" || !board.info || !board.kind) return null;
  const mode = resetMode(board.info, board.kind);
  const keep = keepsWifi(mode, forget);
  const ask = (): void => {
    setForget(false);
    setOpen(true);
  };
  return (
    <section aria-labelledby="reset-title">
      <h3 id="reset-title" className="mb-2 text-base font-semibold">
        {t("maintenance.reset.title")}
      </h3>
      {mode === "needs-usb" ? (
        <p className="text-base text-muted-foreground">{t("maintenance.reset.needsUsb")}</p>
      ) : (
        <>
          <p className="mb-3 text-base text-muted-foreground">{t("maintenance.reset.text")}</p>
          <Button variant="outline" onClick={ask}>
            {t("maintenance.reset.button")}
          </Button>
          <ConfirmDialog
            open={open}
            onOpenChange={setOpen}
            title={t("maintenance.reset.dialogTitle")}
            confirm={t("maintenance.reset.confirm")}
            tone="danger"
            onConfirm={() => void session.resetSettings(keep)}
            extra={
              mode === "choose" && (
                <label htmlFor={checkId} className="mb-4 flex min-h-11 cursor-pointer items-center gap-3 text-base">
                  <input
                    id={checkId}
                    type="checkbox"
                    checked={forget}
                    onChange={(event) => setForget(event.target.checked)}
                    className="size-6 accent-primary"
                  />
                  {t("maintenance.reset.forgetWifi")}
                </label>
              )
            }
          >
            {mode === "forget" ? (
              <p>{t("maintenance.reset.dialogText")}</p>
            ) : (
              <>
                <p>{t("maintenance.reset.everySetting")}</p>
                {keep ? (
                  <>
                    <p>{t("maintenance.reset.wifiKept")}</p>
                    {board.settings?.network_login === true && <p>{t("maintenance.reset.loginOff")}</p>}
                  </>
                ) : (
                  <Banner tone="warning">{t("maintenance.reset.forgetWarning")}</Banner>
                )}
                {mode === "keep" && <p>{t("maintenance.reset.forgetNeedsUsb")}</p>}
              </>
            )}
          </ConfirmDialog>
        </>
      )}
    </section>
  );
}

/** The rare and careful tools, last on the page: reset, and installing firmware over a USB cable. */
export function MaintenanceCard({ published, go }: { published: FirmwareManifest | null; go: (route: Route) => void }) {
  const { t } = useTranslation("device");
  const { board } = useBoard();
  return (
    <Card aria-labelledby="maintenance-title">
      <CardTitle id="maintenance-title">{t("maintenance.title")}</CardTitle>
      {/* Each part's root is a <section>: the divider between two parts is drawn on that */}
      <div className="flex flex-col gap-5 [&>section+section]:border-t [&>section+section]:border-border [&>section+section]:pt-5">
        <ResetPart />
        {board.served !== null ? (
          <section aria-labelledby="install-title">
            <h3 id="install-title" className="mb-2 text-base font-semibold">
              {t("install.title")}
            </h3>
            <p className="text-base text-muted-foreground" data-testid="install-served-note">
              {t("maintenance.servedNote")}
            </p>
          </section>
        ) : (
          <FirmwareInstall published={published} go={go} />
        )}
      </div>
    </Card>
  );
}

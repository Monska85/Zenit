// SPDX-License-Identifier: GPL-3.0-or-later

import { useTranslation } from "react-i18next";
import { Card, CardTitle } from "../../ui/components/card";

const link = "inline-flex min-h-11 items-center font-medium text-primary underline";

/** The generator's privacy note (docs/web/dome-generator-v1.md#privacy-and-the-one-outside-request). */
export function PrivacyNote({ id }: { id: string }) {
  const { t } = useTranslation("dome");
  return (
    <Card aria-labelledby={`${id}-title`} id={id} tabIndex={-1}>
      <CardTitle id={`${id}-title`}>{t("privacy.title")}</CardTitle>
      <ul className="list-disc space-y-2 pl-5 text-base">
        <li>{t("privacy.inPage")}</li>
        <li>{t("privacy.map")}</li>
        <li>{t("privacy.nothingElse")}</li>
        <li>{t("privacy.nothingStored")}</li>
      </ul>
      <p className="mt-2 text-base">
        <a className={link} href="https://osmfoundation.org/wiki/Privacy_Policy" rel="noreferrer noopener">
          {t("privacy.osmPolicy")}
        </a>
      </p>
    </Card>
  );
}

/** The sources of the data, with their licenses. */
export function Sources({ id }: { id: string }) {
  const { t } = useTranslation("dome");
  const sources = [
    { key: "stars", href: "https://github.com/astronexus/HYG-Database" },
    { key: "cities", href: "https://www.geonames.org/" },
    { key: "map", href: "https://www.openstreetmap.org/copyright" },
    { key: "font", href: "https://github.com/liberationfonts/liberation-fonts" },
    { key: "planets", href: "https://ssd.jpl.nasa.gov/planets/eph_export.html" },
    { key: "skyfield", href: "https://rhodesmill.org/skyfield/" },
  ] as const;
  return (
    <Card aria-labelledby={`${id}-title`} id={id} tabIndex={-1}>
      <CardTitle id={`${id}-title`}>{t("sources.title")}</CardTitle>
      <ul className="text-base">
        {sources.map(({ key, href }) => (
          <li key={key}>
            <a className={link} href={href} rel="noreferrer noopener">
              {t(`sources.${key}`)}
            </a>
          </li>
        ))}
        <li>
          <a className={link} href="./THIRD_PARTY_NOTICES.txt">
            {t("sources.notices")}
          </a>
        </li>
        <li>
          <a className={link} href={__REPOSITORY_URL__} rel="noreferrer noopener">
            {t("sources.code")}
          </a>
        </li>
      </ul>
    </Card>
  );
}

"use client";

import * as React from "react";
import type { CampaignsSnapshot } from "./offline-store";
import { saveCopy } from "./use-campaigns-offline";

/** Mounted on the campaign pages seen online: keeps the phone's offline copy as fresh as the page. Renders nothing. */
export function CampaignsOfflineCopy({ snapshot }: { snapshot: CampaignsSnapshot }) {
  React.useEffect(() => saveCopy(snapshot), [snapshot]);
  return null;
}

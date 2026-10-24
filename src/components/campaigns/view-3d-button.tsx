import { Box } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/** Opens the marketplace's 3D view of a stand (étudiant 1). Until it has one, says so instead of hiding the action. */
export function View3dButton({ url, standName }: { url: string | null; standName: string }) {
  const t = useTranslations("Campaigns.form");
  if (!url) {
    return <Button type="button" variant="outline" size="sm" disabled><Box />{t("view3dSoon")}<span className="sr-only">: {standName}</span></Button>;
  }
  return (
    <Button asChild variant="outline" size="sm">
      <a href={url} target="_blank" rel="noopener noreferrer"><Box />{t("view3d")}<span className="sr-only">: {standName}</span></a>
    </Button>
  );
}

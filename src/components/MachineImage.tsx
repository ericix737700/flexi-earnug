import { useState } from "react";
import starter from "@/assets/machines/starter-miner.webp.asset.json";
import power from "@/assets/machines/power-engine.webp.asset.json";
import titan from "@/assets/machines/titan-reactor.webp.asset.json";
import { cn } from "@/lib/utils";

const images: Record<string, string> = {
  "c5301a78-4c9a-47fd-8b66-ff877128ce81": starter.url,
  "93aebc83-32da-4154-bb83-be668e3d8c88": power.url,
  "c5a6c09a-690a-4d69-8683-be30c5e21d38": titan.url,
};

export function MachineImage({ id, name, imageUrl, className }: {
  id?: string; name: string; imageUrl?: string | null; className?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const fallback = (id && images[id]) || starter.url;
  const source = imageUrl && imageUrl !== failedUrl ? imageUrl : fallback;
  return <img src={source} alt={`${name} investment machine illustration`} loading="lazy" decoding="async"
    width={640} height={640} className={cn("h-full w-full object-cover", className)}
    onError={() => { if (source !== fallback) setFailedUrl(source); }} />;
}
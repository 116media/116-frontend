import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cache } from "react";

import type { IShortVideoEntity } from "@/modules/shorts/domain/entities/IShortVideoEntity";
import { SHORT_RETURN_TO_PARAM } from "@/modules/shorts/presentation/constants/shortRoutes";
import { ShortDetailContainer } from "@/modules/shorts/presentation/containers/ShortDetailContainer";
import { dummyShortBySlug } from "@/modules/shorts/presentation/data/shorts.dummy";
import { resolveShortReturnPath } from "@/modules/shorts/presentation/utils/navigation/navigation.utils";
import { createServerCradle } from "@/shared/infrastructure/server.cradle";
import { SHORTS_PATH } from "@/shared/presentation/constants/paths";
import { htmlToPlainText } from "@/shared/presentation/utils/html/html.utils";
import { getServerTranslation } from "@/shared/presentation/utils/i18n/i18n.server.utils";

/**
 * Props for the short detail route and its metadata.
 *
 * @interface ShortDetailRouteProps
 * @property {Promise<{ slug: string }>} params - The route params promise carrying the short `slug`.
 * @property {Promise<Record<string, string | string[] | undefined>>} searchParams - Route query parameters.
 */
interface ShortDetailRouteProps {
    params: Promise<{ slug: string }>;
    searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * fetchShort
 *
 * @description
 * Fetches the short by slug through the server cradle, memoized per request with
 * React `cache` so the page render and `generateMetadata` share one backend call.
 * Falls back to the padded short the slug names while the backend has few active
 * shorts, mirroring the video and article routes; returns null for a genuine miss.
 *
 * @param slug - The short slug from the route.
 * @returns The resolved short entity, or null.
 */
const fetchShort = cache(
    async (slug: string): Promise<{ short: IShortVideoEntity | null; isLive: boolean }> => {
        const cradle = await createServerCradle();
        const result = await cradle.getShortBySlugUseCase.execute(slug);
        return result.ok
            ? { short: result.value, isLive: true }
            : { short: dummyShortBySlug(slug), isLive: false };
    }
);

/**
 * generateMetadata
 *
 * @description
 * Server-side share preview for a shared short: the short's title, its thumbnail as
 * the Open Graph / Twitter image, and the canonical `/shorts/{slug}` URL. Falls back
 * to generic copy when the short cannot be resolved.
 *
 * @param params - The route params promise carrying the short `slug`.
 * @returns The metadata for the short deep-link page.
 */
export async function generateMetadata({ params }: ShortDetailRouteProps): Promise<Metadata> {
    const { slug } = await params;
    const [{ short }, { t }] = await Promise.all([fetchShort(slug), getServerTranslation()]);

    if (!short) return { title: t("shorts.player.notFound") };

    const title = htmlToPlainText(short.title);
    const canonical = `/shorts/${short.slug}`;
    const images = short.thumbnailUrl ? [short.thumbnailUrl] : [];

    return {
        title,
        alternates: { canonical },
        openGraph: {
            type: "video.other",
            title,
            url: canonical,
            images,
            videos: short.videoUrl ? [short.videoUrl] : undefined
        },
        twitter: {
            card: "summary_large_image",
            title,
            images
        }
    };
}

/**
 * ShortDetailPage
 *
 * @description
 * The public by-slug short route (`/shorts/[slug]`). Fetches the short server-side
 * (request-memoized, shared with `generateMetadata`) for the share preview and seeds
 * the client container as `initialData` so the player opens without a refetch.
 *
 * A slug retired by a rename still resolves; the reader is sent on to the current URL
 * with a temporary redirect until the behaviour is trusted enough to make it permanent.
 *
 * @param params - The route params promise carrying the short `slug`.
 */
export default async function ShortDetailPage({ params, searchParams }: ShortDetailRouteProps) {
    const [{ slug }, query] = await Promise.all([params, searchParams]);
    const { short, isLive } = await fetchShort(slug);

    if (isLive && short && short.slug !== slug) redirect(`${SHORTS_PATH}/${short.slug}`);

    const returnTo = resolveShortReturnPath(query[SHORT_RETURN_TO_PARAM]);

    return (
        <ShortDetailContainer
            slug={slug}
            returnTo={returnTo}
            initialData={short ?? undefined}
        />
    );
}

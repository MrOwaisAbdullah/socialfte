/**
 * Discord webhook endpoint — Week 3, Step 8.
 *
 * Handles Discord interactions:
 * - Type 1 (PING → PONG) — required for endpoint verification
 * - Type 3 (button click → update post state in DB, or open the Edit modal)
 * - Type 5 (MODAL_SUBMIT → write the new caption to posts.caption)
 *
 * Ed25519 signature verification is mandatory — Discord disables the endpoint if it fails.
 * Uses the `tweetnacl` package for signature verification.
 *
 * The Edit flow uses a Discord modal rather than "reply in the channel and we'll
 * read it" — the Interactions webhook this route implements only ever receives
 * interaction events (buttons, modals), never arbitrary channel messages. Reading
 * a plain-text reply would require a separate, persistent Gateway-bot connection;
 * a modal collects the same freeform text without leaving the webhook model.
 */
import { NextRequest, NextResponse } from "next/server";
import nacl from "tweetnacl";
import { db } from "@/lib/db/client";
import { brands, posts, auditLog } from "@/lib/db/schema";
import { and, eq } from "drizzle-orm";
import { canMove, STATE_LABELS } from "@/lib/post-states";
import { nextPlace } from "@/lib/slots";
import { latestVersion, postHash, type Content } from "@/lib/versions";
import { when } from "@/lib/when";

const needsDashboard = (content?: Content) => Boolean(content?.review_role || content?.expires_at);

const CAPTION_MAX = 2200; // matches TikTok's title limit; comfortably under every platform's cap

/**
 * POST /api/webhooks/discord
 * 
 * Receives Discord interactions (button clicks, PING).
 * Must respond with correct status codes or Discord disables the endpoint.
 */
export async function POST(req: NextRequest) {
  const signature = req.headers.get("x-signature-ed25519");
  const timestamp = req.headers.get("x-signature-timestamp");
  const body = await req.text();

  // Validate required headers
  if (!signature || !timestamp) {
    return new Response("Missing signature headers", { status: 401 });
  }

  // Ed25519 signature verification — MANDATORY
  // Discord disables the endpoint if verification fails repeatedly
  const publicKey = process.env.DISCORD_PUBLIC_KEY;
  if (!publicKey) {
    console.error("DISCORD_PUBLIC_KEY not configured");
    return new Response("Server configuration error", { status: 500 });
  }

  const isValid = nacl.sign.detached.verify(
    Buffer.from(timestamp + body),
    Buffer.from(signature, "hex"),
    Buffer.from(publicKey, "hex")
  );

  if (!isValid) {
    console.error("Invalid Discord signature");
    return new Response("Bad signature", { status: 401 });
  }

  // Parse the interaction
  let interaction;
  try {
    interaction = JSON.parse(body);
  } catch (e) {
    return new Response("Invalid JSON", { status: 400 });
  }

  // Type 1: PING → PONG (required for endpoint verification)
  // Discord sends this when you save the endpoint and periodically after
  if (interaction.type === 1) {
    return NextResponse.json({ type: 1 });
  }

  // Type 3: BUTTON_CLICK
  if (interaction.type === 3) {
    const customId = interaction.data?.custom_id;
    if (!customId) {
      return NextResponse.json({ type: 6 }); // ACKNOWLEDGE
    }

    const [action, postId, seen] = customId.split(":");

    // Handle cover-frame picks — three buttons, custom_id "cover:{postId}:{n}"
    if (action === "cover") {
      const [, coverPostId, frameIndexStr] = customId.split(":");
      const frameIndex = Number(frameIndexStr) - 1; // buttons are 1-indexed

      try {
        const [post] = await db
          .select({ coverFrameCandidates: posts.coverFrameCandidates })
          .from(posts)
          .where(eq(posts.id, coverPostId));

        const candidates = (post?.coverFrameCandidates ?? []) as Array<{ url: string; score: number }>;
        const chosen = candidates[frameIndex];

        if (!chosen) {
          return NextResponse.json({
            type: 4,
            data: { content: "That cover frame is no longer available.", flags: 64 },
          });
        }

        // The chosen cover overwrites render_url directly — no separate
        // thumbnail field (data-model.md).
        await db
          .update(posts)
          .set({ renderUrl: chosen.url, updatedAt: new Date() })
          .where(eq(posts.id, coverPostId));

        await db.insert(auditLog).values({
          actor: "discord_webhook",
          action: "cover_frame_selected",
          subjectId: coverPostId,
          payload: {
            discordUserId: interaction.member?.user?.id,
            discordUsername: interaction.member?.user?.username,
            frameIndex: frameIndex + 1,
            url: chosen.url,
            score: chosen.score,
          },
        });

        // Update the main embed's image to the chosen cover and drop the
        // cover-frame picker row, keeping Approve/Edit/Skip intact.
        const originalMessage = interaction.message;
        const mainEmbed = originalMessage?.embeds?.[0];
        const approvalRow = originalMessage?.components?.[0];

        return NextResponse.json({
          type: 7, // UPDATE_MESSAGE
          data: {
            embeds: mainEmbed ? [{ ...mainEmbed, image: { url: chosen.url } }] : undefined,
            components: approvalRow ? [approvalRow] : [],
          },
        });
      } catch (error) {
        console.error("Failed to select cover frame:", error);
        return NextResponse.json({
          type: 4,
          data: { content: `Failed to select cover frame: ${error}`, flags: 64 },
        });
      }
    }

    // Handle approve/skip/edit actions
    const stateMap: Record<string, string> = {
      approve: "approved",
      skip: "skipped",
    };

    const newState = stateMap[action];
    if (newState && postId) {
      try {
        const [current] = await db
          .select({ state: posts.state, brandId: posts.brandId, platform: posts.platform, format: posts.format, renderUrl: posts.renderUrl, isTest: posts.isTest, caption: posts.caption, scheduledAt: posts.scheduledAt })
          .from(posts)
          .where(eq(posts.id, postId));
        const refused = !current
          ? "This post no longer exists."
          : current.isTest
            ? "This is a test draft. It cannot be approved."
          : newState === "approved" && seen && !postHash(current, await latestVersion(postId)).startsWith(seen)
            ? "This post changed after this card was sent. Approve it in the dashboard."
          : newState === "approved" && needsDashboard((await latestVersion(postId))?.content as Content | undefined)
            ? "This post has a source date or needs a named reviewer. Approve it in the dashboard."
          : !canMove(current.state, newState)
            ? `Nothing changed. This post is now "${STATE_LABELS[current.state] ?? current.state}".`
            : newState === "approved" && !current.renderUrl
              ? "This post has no image or video yet."
              : null;
        if (refused) {
          return NextResponse.json({ type: 4, data: { content: refused, flags: 64 } });
        }

        // The same place it would get in the dashboard: the next free one within the daily limit.
        const [brand] = await db.select({ id: brands.id, timezone: brands.timezone, caps: brands.caps, posting: brands.posting }).from(brands).where(eq(brands.id, current.brandId));
        const { changed, scheduledAt } = await db.transaction(async (tx) => {
          const scheduledAt = newState === "approved" ? await nextPlace(tx, brand, current) : current.scheduledAt;
          const changed = await tx.update(posts)
            .set({ state: newState, scheduledAt, updatedAt: new Date() })
            .where(and(eq(posts.id, postId), eq(posts.state, current.state)))
            .returning({ id: posts.id });
          return { changed, scheduledAt };
        });
        if (changed.length === 0) {
          return NextResponse.json({
            type: 4,
            data: { content: "This post just changed. Open the dashboard to see it.", flags: 64 },
          });
        }

        // Write audit log
        await db.insert(auditLog).values({
          actor: "discord_webhook",
          action: `post_${newState}`,
          subjectId: postId,
          payload: {
            discordUserId: interaction.member?.user?.id,
            discordUsername: interaction.member?.user?.username,
            action,
            scheduledAt,
          },
        });

        // Return UPDATE_MESSAGE to edit the original card in place
        return NextResponse.json({
          type: 7, // UPDATE_MESSAGE
          data: {
            content: newState === "approved" && scheduledAt ? `**APPROVED**. It goes out ${when(scheduledAt.toISOString(), brand.timezone)}.` : `**${action.toUpperCase()}D**`,
            components: [], // Remove buttons after action
          },
        });
      } catch (error) {
        console.error("Failed to update post state:", error);
        return NextResponse.json({
          type: 4, // CHANNEL_MESSAGE
          data: {
            content: `Failed to update post: ${error}`,
            flags: 64, // EPHEMERAL
          },
        });
      }
    }

    // Handle edit action — open a modal pre-filled with the current caption
    if (action === "edit" && postId) {
      try {
        const [post] = await db
          .select({ caption: posts.caption })
          .from(posts)
          .where(eq(posts.id, postId));

        return NextResponse.json({
          type: 9, // MODAL
          data: {
            custom_id: `edit_modal:${postId}`,
            title: "Edit caption",
            components: [
              {
                type: 18, // Label — Action Row + Text Input is deprecated in modals
                label: "New caption",
                component: {
                  type: 4, // Text Input
                  custom_id: "new_caption",
                  style: 2, // Paragraph (multi-line)
                  value: post?.caption ?? "",
                  max_length: CAPTION_MAX,
                  required: true,
                },
              },
            ],
          },
        });
      } catch (error) {
        console.error("Failed to open edit modal:", error);
        return NextResponse.json({ type: 6 }); // ACKNOWLEDGE
      }
    }

    // Unknown action — just acknowledge
    return NextResponse.json({ type: 6 });
  }

  // Type 5: MODAL_SUBMIT — the Edit modal was submitted
  if (interaction.type === 5) {
    const customId = interaction.data?.custom_id ?? "";
    const [modalAction, postId] = customId.split(":");

    if (modalAction !== "edit_modal" || !postId) {
      return NextResponse.json({ type: 6 }); // ACKNOWLEDGE
    }

    // Modal Submit Data Structure: components is an array of Label wrappers,
    // each holding one `component` with the submitted `value`.
    const newCaption: string | undefined =
      interaction.data?.components?.[0]?.component?.value;

    if (typeof newCaption !== "string") {
      return NextResponse.json({
        type: 4,
        data: { content: "No caption text received — nothing was changed.", flags: 64 },
      });
    }

    try {
      await db
        .update(posts)
        .set({ caption: newCaption, updatedAt: new Date() })
        .where(eq(posts.id, postId));

      await db.insert(auditLog).values({
        actor: "discord_webhook",
        action: "caption_edited",
        subjectId: postId,
        payload: {
          discordUserId: interaction.member?.user?.id,
          discordUsername: interaction.member?.user?.username,
          captionLength: newCaption.length,
        },
      });

      // Modals opened from a button carry the original message on `interaction.message`.
      // Re-render its embed with the new caption in place, keeping the Approve/Edit/Skip
      // buttons intact — editing isn't a terminal state, the post still needs a decision.
      const originalMessage = interaction.message;
      const originalEmbed = originalMessage?.embeds?.[0];

      if (originalEmbed) {
        return NextResponse.json({
          type: 7, // UPDATE_MESSAGE
          data: {
            embeds: [{ ...originalEmbed, description: newCaption }],
            components: originalMessage.components,
          },
        });
      }

      // No original message to update against (shouldn't normally happen) — just confirm.
      return NextResponse.json({
        type: 4,
        data: { content: "Caption updated.", flags: 64 },
      });
    } catch (error) {
      console.error("Failed to save edited caption:", error);
      return NextResponse.json({
        type: 4,
        data: { content: `Failed to save caption: ${error}`, flags: 64 },
      });
    }
  }

  // Unknown interaction type — acknowledge
  return NextResponse.json({ type: 6 });
}

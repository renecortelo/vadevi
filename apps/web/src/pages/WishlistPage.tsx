import {
  type CurrencyCode,
  fromMinorUnits,
  supportedCurrencies,
  toMinorUnits,
  type WineLookupItem,
  type WishlistItem,
  type WishlistListResponse,
} from "@vadevi/contracts";
import { useMemo, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import { parseDecimalInput } from "../lib/decimal";
import { useAuth } from "../auth/AuthContext";
import { offlineDatabase, partitionId } from "../offline/database";
import { createIdempotencyKey } from "../security/idempotency";
import { lookupWines } from "../services/api";
import { createWishlistItem, getWishlist, updateWishlistItem } from "../services/cellar";
import { WinePicker } from "../components/WinePicker";
import { useSession } from "../session/SessionContext";
import { LoadError } from "../components/LoadError";
import { LoadMoreButton } from "../components/LoadMoreButton";
import { NeedsConnection } from "../components/NeedsConnection";
import { useOnlineStatus } from "../lib/online-status";
import { useNextPage, useRefresh, useServerOrCopy } from "../lib/offline-query";

const emptyWishlist: WishlistListResponse = { data: [], hasMore: false, nextCursor: null };

interface WishlistScreen {
  items: WishlistListResponse;
  /** The wines an item can be for. */
  wines: WineLookupItem[];
}

/** One empty list, so a screen with no wines yet does not make a new one each render. */
const noWines: WineLookupItem[] = [];

export function WishlistPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { bootstrap } = useSession();
  const spaceId = bootstrap.data.user.activeSpaceId;
  const userId = user?.uid ?? "";
  const [searched, setSearched] = useState<WineLookupItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [wineId, setWineId] = useState("");
  const [reason, setReason] = useState("");
  const [priority, setPriority] = useState("2");
  const [targetPrice, setTargetPrice] = useState("");
  const [targetCurrency, setTargetCurrency] = useState<CurrencyCode>("EUR");

  // The Space's in the key: a Space switched mid-read cannot show the old
  // one's answer under the new one's name.
  const queryKey = useMemo(() => ["wishlist", userId, spaceId], [spaceId, userId]);
  const wishlist = useServerOrCopy<WishlistScreen>(
    queryKey,
    {
      ask: async (signal) => {
        const [items, wines] = await Promise.all([
          getWishlist(user!, spaceId, undefined, signal),
          lookupWines(user!, spaceId, undefined, signal),
        ]);
        return { items, wines };
      },
      copy: async () => {
        const [kept, memory] = await Promise.all([
          offlineDatabase.wishlist.get(partitionId(userId, spaceId)),
          offlineDatabase.snapshots.where("[userId+spaceId]").equals([userId, spaceId]).toArray(),
        ]);
        return {
          items: kept?.response ?? emptyWishlist,
          wines: memory.map((snapshot) => snapshot.wine),
        };
      },
      keep: ({ items }) =>
        offlineDatabase.wishlist.put({
          id: partitionId(userId, spaceId),
          response: items,
          spaceId,
          updatedAt: new Date().toISOString(),
          userId,
        }),
    },
    { enabled: user !== null },
  );
  const response = wishlist.data?.value.items ?? emptyWishlist;
  const wines = searched ?? wishlist.data?.value.wines ?? noWines;
  const usingCache = wishlist.data?.fromCopy ?? false;
  const online = useOnlineStatus();
  const refresh = useRefresh(queryKey);
  const { loading: loadingMore, nextPage } = useNextPage<WishlistScreen>(queryKey);
  async function load() {
    setSearched(null);
    await refresh();
  }

  const wineById = useMemo(
    () => new Map(wines.map((wine): [string, WineLookupItem] => [wine.id, wine])),
    [wines],
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (user === null || !online || wineId.length === 0) return;
    const parsedTarget = parseDecimalInput(targetPrice);
    setSaving(true);
    setFailed(false);
    try {
      await createWishlistItem(
        user,
        spaceId,
        {
          priority: Number.parseInt(priority, 10),
          reason,
          ...(parsedTarget === null || !Number.isFinite(parsedTarget)
            ? {}
            : { targetAmountMinor: toMinorUnits(parsedTarget, targetCurrency), targetCurrency }),
          wineId,
        },
        createIdempotencyKey(),
      );
      setReason("");
      setTargetPrice("");
      await load();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  async function close(item: WishlistItem, state: "dismissed" | "purchased") {
    if (user === null || !online) return;
    setSaving(true);
    try {
      await updateWishlistItem(user, spaceId, item.id, { state, version: item.version });
      await load();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  function showMore() {
    const cursor = response.nextCursor;
    if (user === null || cursor === null) return;
    void nextPage(
      () => getWishlist(user, spaceId, undefined, undefined, cursor),
      (current, page) => ({
        ...current,
        items: { ...page, data: [...current.items.data, ...page.data] },
      }),
    );
  }

  /** Refresh the pickable wines from the server as the reader types. Without
   *  this the picker can only offer the page of wines already loaded, which is
   *  where the old hundred-wine ceiling still bit. */
  async function searchWines(query: string) {
    if (user === null || !online) return;
    try {
      setSearched(await lookupWines(user, spaceId, query));
    } catch {
      // Keep whatever is already offered; the reader can still pick from it.
    }
  }

  return (
    <section className="collection-page">
      <header className="page-heading collection-heading">
        <div>
          <p className="eyebrow">{t("wishlist.eyebrow")}</p>
          <h1>{t("wishlist.title")}</h1>
          <p>{t("wishlist.body")}</p>
        </div>
      </header>
      {usingCache ? <p className="offline-banner">{t("wishlist.cached")}</p> : null}
      {wishlist.data?.failed === true ? (
        <LoadError
          message={t("wishlist.loadError")}
          onRetry={() => void wishlist.refetch()}
          retrying={wishlist.isFetching}
        />
      ) : null}
      {failed ? <p className="form-error">{t("wishlist.error")}</p> : null}
      <section className="collection-form-card">
        <h2>{t("wishlist.addTitle")}</h2>
        <form className="collection-form" onSubmit={(event) => void submit(event)}>
          <WinePicker
            onSearch={searchWines}
            label={t("wishlist.wine")}
            onChange={setWineId}
            onCreated={() => load()}
            required
            value={wineId}
            wines={wines}
          />
          <label>
            {t("wishlist.reason")}
            <input
              maxLength={500}
              onChange={(event) => setReason(event.target.value)}
              required
              value={reason}
            />
          </label>
          <label>
            {t("wishlist.priority")}
            <select onChange={(event) => setPriority(event.target.value)} value={priority}>
              <option value="1">{t("wishlist.priorityValue.1")}</option>
              <option value="2">{t("wishlist.priorityValue.2")}</option>
              <option value="3">{t("wishlist.priorityValue.3")}</option>
            </select>
          </label>
          <label>
            {t("wishlist.targetPrice")}
            <input
              inputMode="decimal"
              onChange={(event) => setTargetPrice(event.target.value)}
              value={targetPrice}
            />
          </label>
          <label>
            {t("cellar.currency")}
            <select
              onChange={(event) => setTargetCurrency(event.target.value as CurrencyCode)}
              value={targetCurrency}
            >
              {supportedCurrencies.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </label>
          <button className="primary-button" disabled={saving || !online || wines.length === 0}>
            {saving ? t("wishlist.saving") : t("wishlist.addAction")}
          </button>
          <NeedsConnection />
        </form>
        {!online ? <p>{t("wishlist.onlineRequired")}</p> : null}
      </section>
      <section>
        <h2>{t("wishlist.itemsTitle")}</h2>
        {response.data.length === 0 ? (
          <div className="empty-state">
            <p>{t("wishlist.empty")}</p>
          </div>
        ) : (
          <div className="wishlist-grid">
            {response.data.map((item: WishlistItem) => {
              const wine = item.wine ?? wineById.get(item.wineId);
              return (
                <article className="wishlist-card" key={item.id}>
                  <span className="evidence-chip" data-evidence="personal">
                    {t(`wishlist.state.${item.state}`)}
                  </span>
                  <h3>{wine?.displayName ?? t("wishlist.unknownWine")}</h3>
                  <p>{item.reason}</p>
                  <p>{t("wishlist.priorityDisplay", { priority: item.priority })}</p>
                  {item.targetAmountMinor === null ? null : (
                    <strong>
                      {new Intl.NumberFormat(undefined, {
                        style: "currency",
                        currency: item.targetCurrency ?? "EUR",
                      }).format(
                        fromMinorUnits(item.targetAmountMinor, item.targetCurrency ?? "EUR"),
                      )}
                    </strong>
                  )}
                  {item.state === "active" ? (
                    <div className="collection-card-actions">
                      <button
                        disabled={saving || !online}
                        onClick={() => void close(item, "purchased")}
                        type="button"
                      >
                        {t("wishlist.markPurchased")}
                      </button>
                      <button
                        disabled={saving || !online}
                        onClick={() => void close(item, "dismissed")}
                        type="button"
                      >
                        {t("wishlist.dismiss")}
                      </button>
                      <NeedsConnection />
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
        {(response.nextCursor ?? null) === null ? null : (
          <LoadMoreButton
            count={response.data.length}
            loading={loadingMore}
            onClick={() => showMore()}
          />
        )}
      </section>
    </section>
  );
}

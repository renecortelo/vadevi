import "./ShopPage.css";

import {
  type CurrencyCode,
  fromMinorUnits,
  type PriceObservation,
  type PriceObservationListResponse,
  supportedCurrencies,
  toMinorUnits,
  type WineLookupItem,
} from "@vadevi/contracts";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import { parseDecimalInput } from "../lib/decimal";
import { useAuth } from "../auth/AuthContext";
import { offlineDatabase } from "../offline/database";
import { createIdempotencyKey } from "../security/idempotency";
import { lookupWines } from "../services/api";
import { createPriceObservation, getPriceObservations } from "../services/cellar";
import { WinePicker } from "../components/WinePicker";
import { useSession } from "../session/SessionContext";
import { LoadMoreButton } from "../components/LoadMoreButton";
import { useLatestLoad } from "../lib/latest-load";
import { useOnlineStatus } from "../lib/online-status";
import { NeedsConnection } from "../components/NeedsConnection";
import { useLoadMore } from "../lib/load-more";

function priceSnapshotId(userId: string, spaceId: string, wineId: string) {
  return `${userId}:${spaceId}:${wineId}`;
}

export function ShopPage() {
  const { i18n, t } = useTranslation();
  const { user } = useAuth();
  const { bootstrap } = useSession();
  const spaceId = bootstrap.data.user.activeSpaceId;
  const [wines, setWines] = useState<WineLookupItem[]>([]);
  const [wineId, setWineId] = useState("");
  const [prices, setPrices] = useState<PriceObservationListResponse>({
    data: { hasMore: false, nextCursor: null, observations: [], warnings: [] },
  });
  const [usingCache, setUsingCache] = useState(false);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const online = useOnlineStatus();
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>("EUR");
  const [merchantName, setMerchantName] = useState("");
  const [channel, setChannel] = useState<PriceObservation["channel"]>("physical");
  const [sourceType, setSourceType] = useState<"merchant" | "receipt" | "shelf">("shelf");
  const [vintageMatch, setVintageMatch] = useState<PriceObservation["vintageMatch"]>("unknown");

  const startLoad = useLatestLoad();
  const { loading: loadingMore, loadMore, restart } = useLoadMore();
  const loadPrices = useCallback(async () => {
    const isLatest = startLoad();
    restart();
    // The previous wine's prices are cleared at once: an answer for the new
    // one that has not arrived yet is an empty list, not the old one's.
    setPrices({ data: { hasMore: false, nextCursor: null, observations: [], warnings: [] } });
    if (wineId.length === 0 || user === null) return;
    const id = priceSnapshotId(user.uid, spaceId, wineId);
    if (!navigator.onLine) {
      const cached = await offlineDatabase.prices.get(id);
      if (!isLatest()) return;
      if (cached !== undefined) setPrices(cached.response);
      setUsingCache(true);
      return;
    }
    try {
      const response = await getPriceObservations(user, spaceId, wineId, { freshnessDays: 90 });
      if (!isLatest()) return;
      setPrices(response);
      setUsingCache(false);
      await offlineDatabase.prices.put({
        id,
        response,
        spaceId,
        updatedAt: new Date().toISOString(),
        userId: user.uid,
        wineId,
      });
    } catch {
      if (!isLatest()) return;
      setError(true);
      const cached = await offlineDatabase.prices.get(id);
      if (!isLatest()) return;
      if (cached !== undefined) setPrices(cached.response);
      setUsingCache(true);
    }
  }, [restart, spaceId, startLoad, user, wineId]);

  function showMore() {
    const cursor = prices.data.nextCursor;
    if (user === null || cursor === null) return;
    void loadMore(
      () => getPriceObservations(user, spaceId, wineId, { cursor, freshnessDays: 90 }),
      (page) =>
        setPrices((current) => ({
          data: {
            ...page.data,
            observations: [...current.data.observations, ...page.data.observations],
          },
        })),
    );
  }

  // Named, so the picker can ask for the list again after adding a wine to it.
  const loadWines = useCallback(async () => {
    if (user === null) return;
    if (!navigator.onLine) {
      const rows = await offlineDatabase.snapshots
        .where("[userId+spaceId]")
        .equals([user.uid, spaceId])
        .toArray();
      setWines(rows.map((row) => row.wine));
      return;
    }
    try {
      setWines(await lookupWines(user, spaceId));
    } catch {
      setError(true);
    }
  }, [spaceId, user]);

  useEffect(() => {
    // Deferred, like the price load beside it: a state update made
    // synchronously inside an effect cascades into another render.
    queueMicrotask(() => void loadWines());
  }, [loadWines]);

  useEffect(() => {
    queueMicrotask(() => void loadPrices());
  }, [loadPrices]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (user === null || !navigator.onLine || wineId.length === 0) return;
    const parsedAmount = parseDecimalInput(amount) ?? Number.NaN;
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) return;
    setSaving(true);
    setError(false);
    try {
      await createPriceObservation(
        user,
        spaceId,
        wineId,
        {
          amountMinor: toMinorUnits(parsedAmount, currency),
          channel,
          currency,
          merchantName: merchantName.length === 0 ? undefined : merchantName,
          observedAt: new Date().toISOString(),
          sourceType,
          vintageMatch,
        },
        createIdempotencyKey(),
      );
      setAmount("");
      await loadPrices();
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  /** Refresh the pickable wines from the server as the reader types. Without
   *  this the picker can only offer the page of wines already loaded, which is
   *  where the old hundred-wine ceiling still bit. */
  async function searchWines(query: string) {
    if (user === null || !navigator.onLine) return;
    try {
      setWines(await lookupWines(user, spaceId, query));
    } catch {
      // Keep whatever is already offered; the reader can still pick from it.
    }
  }

  return (
    <section className="collection-page">
      <header className="page-heading collection-heading">
        <div>
          <p className="eyebrow">{t("shop.eyebrow")}</p>
          <h1>{t("shop.title")}</h1>
          <p>{t("shop.body")}</p>
        </div>
      </header>
      {usingCache ? <p className="offline-banner">{t("shop.cached")}</p> : null}
      {error ? <p className="form-error">{t("shop.error")}</p> : null}
      <WinePicker
        onSearch={searchWines}
        label={t("shop.wine")}
        onChange={setWineId}
        onCreated={() => loadWines()}
        value={wineId}
        wines={wines}
      />
      <section className="collection-form-card">
        <h2>{t("shop.recordTitle")}</h2>
        <p>{t("shop.coverageWarning")}</p>
        <form className="collection-form" onSubmit={(event) => void submit(event)}>
          <label>
            {t("shop.amount")}
            <input
              inputMode="decimal"
              onChange={(event) => setAmount(event.target.value)}
              required
              value={amount}
            />
          </label>
          <label>
            {t("shop.currency")}
            <select
              onChange={(event) => setCurrency(event.target.value as CurrencyCode)}
              value={currency}
            >
              {supportedCurrencies.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("shop.merchant")}
            <input
              maxLength={200}
              onChange={(event) => setMerchantName(event.target.value)}
              required={sourceType === "merchant"}
              value={merchantName}
            />
          </label>
          <label>
            {t("shop.channel")}
            <select
              onChange={(event) => setChannel(event.target.value as PriceObservation["channel"])}
              value={channel}
            >
              <option value="physical">{t("shop.channelValue.physical")}</option>
              <option value="online">{t("shop.channelValue.online")}</option>
              <option value="unknown">{t("shop.channelValue.unknown")}</option>
            </select>
          </label>
          <label>
            {t("shop.sourceType")}
            <select
              onChange={(event) => setSourceType(event.target.value as typeof sourceType)}
              value={sourceType}
            >
              <option value="shelf">{t("shop.sourceValue.shelf")}</option>
              <option value="receipt">{t("shop.sourceValue.receipt")}</option>
              <option value="merchant">{t("shop.sourceValue.merchant")}</option>
            </select>
          </label>
          <label>
            {t("shop.vintageMatch")}
            <select
              onChange={(event) =>
                setVintageMatch(event.target.value as PriceObservation["vintageMatch"])
              }
              value={vintageMatch}
            >
              <option value="yes">{t("shop.matchValue.yes")}</option>
              <option value="no">{t("shop.matchValue.no")}</option>
              <option value="unknown">{t("shop.matchValue.unknown")}</option>
            </select>
          </label>
          <button className="primary-button" disabled={saving || !online || wineId.length === 0}>
            {saving ? t("shop.saving") : t("shop.recordAction")}
          </button>
          <NeedsConnection />
        </form>
        {!online ? <p>{t("shop.onlineRequired")}</p> : null}
      </section>
      <section>
        <h2>{t("shop.observationsTitle")}</h2>
        {prices.data.observations.length === 0 ? (
          <div className="empty-state">
            <p>{t("shop.empty")}</p>
          </div>
        ) : (
          <div className="price-grid">
            {prices.data.observations.map((price: PriceObservation) => (
              <article className="price-card" key={price.id}>
                <div className="price-card__heading">
                  <strong>
                    {new Intl.NumberFormat(i18n.language, {
                      style: "currency",
                      currency: price.currency,
                    }).format(fromMinorUnits(price.amountMinor, price.currency))}
                  </strong>
                  {price.isStale ? <span>{t("shop.stale")}</span> : <span>{t("shop.recent")}</span>}
                </div>
                <p>{price.merchantName ?? t("shop.merchantUnknown")}</p>
                <dl>
                  <div>
                    <dt>{t("shop.observedAt")}</dt>
                    <dd>
                      <time dateTime={price.observedAt}>
                        {new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" }).format(
                          new Date(price.observedAt),
                        )}
                      </time>
                    </dd>
                  </div>
                  <div>
                    <dt>{t("shop.sourceType")}</dt>
                    <dd>{t(`shop.sourceValue.${price.sourceType}`)}</dd>
                  </div>
                  <div>
                    <dt>{t("shop.vintageMatch")}</dt>
                    <dd>{t(`shop.matchValue.${price.vintageMatch}`)}</dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        )}
        {(prices.data.nextCursor ?? null) === null ? null : (
          <LoadMoreButton
            count={prices.data.observations.length}
            loading={loadingMore}
            onClick={() => showMore()}
          />
        )}
      </section>
    </section>
  );
}

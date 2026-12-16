import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors, tabular } from '@/theme';
import { getAdvice, getPractice, getStrategies, sayYes } from '@/utils/api';

const TABS = ['Imali', 'Practice', 'Strategies', 'Coins'];

const usd = (v) => (v == null ? '-' : '$' + Math.round(v).toLocaleString('en-US'));
const price = (v) => (v == null ? '-' : '$' + v.toLocaleString('en-US', { minimumFractionDigits: v >= 100 ? 2 : v >= 1 ? 3 : 5, maximumFractionDigits: v >= 100 ? 2 : v >= 1 ? 3 : 5 }));
const pct = (v) => (v == null ? '-' : Math.round(v * 100) + '%');
const signedR = (v) => (v == null ? '-' : (v > 0 ? '+' : '') + v + 'R');
const sideColor = (side) => (side === 'BUY' || side === 'buying' ? colors.buy : side === 'SELL' || side === 'selling' ? colors.sell : colors.text2);

function Card({ title, children, tone }) {
  return (
    <View style={[styles.card, tone ? { borderColor: tone } : null]}>
      {title ? <Text style={styles.cardTitle}>{title}</Text> : null}
      {children}
    </View>
  );
}

function Button({ label, onPress, kind, busy }) {
  const gold = kind === 'gold';
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={busy}
      style={({ pressed }) => [styles.button, gold ? styles.buttonGold : null, { opacity: pressed || busy ? 0.6 : 1 }]}>
      {busy ? <ActivityIndicator color={gold ? colors.onGold : colors.text} /> : <Text style={[styles.buttonLabel, gold ? { color: colors.onGold } : null]}>{label}</Text>}
    </Pressable>
  );
}

const Fact = ({ label, value, color }) => (
  <View style={styles.fact}>
    <Text style={styles.factLabel}>{label}</Text>
    <Text style={[styles.factValue, tabular, color ? { color } : null]}>{value}</Text>
  </View>
);

/** Bought against sold for one coin, window by window. */
function Flow({ flow }) {
  return (
    <View style={styles.block}>
      <Text style={styles.blockTitle}>Order flow: <Text style={{ color: sideColor(flow.side) }}>{flow.side}</Text></Text>
      <Text style={styles.body}>{flow.why}</Text>
      {flow.windows.map((w) => (
        <Text key={w.minutes} style={[styles.small, tabular]}>
          Last {w.minutes} min: bought {usd(w.buyUsd)}, sold {usd(w.sellUsd)} ({pct(w.buyShare)} bought){w.whole ? '' : ' · part of this window only'}
        </Text>
      ))}
    </View>
  );
}

function Candl({ candl, side }) {
  return (
    <View style={styles.block}>
      <Text style={styles.blockTitle}>Candl signal: <Text style={{ color: sideColor(side) }}>{side}</Text> · {candl.verdict}</Text>
      <Text style={styles.body}>{candl.reason}</Text>
      {candl.checks.map((c) => (
        <Text key={c.name} style={styles.small}>{c.ok === true ? '✓' : c.ok === false ? '✕' : '?'} {c.name}: {c.detail}</Text>
      ))}
    </View>
  );
}

function AdviceTab({ advice, onYes, saying, answered, onNo }) {
  const s = advice.suggestion;
  return (
    <>
      <Card tone={s ? colors.gold : null}>
        <Text style={styles.say}>{advice.say}</Text>
        <Text style={styles.body}>{advice.detail}</Text>
        {s ? (
          <>
            <Text style={styles.body}>{s.why}</Text>
            <View style={styles.facts}>
              <Fact label="Price now" value={price(s.price)} />
              <Fact label="Target" value={price(s.target)} color={colors.buy} />
              <Fact label="Stop" value={price(s.stop)} color={colors.sell} />
            </View>
            <Candl candl={s.candl} side={s.side} />
            <Flow flow={s.flow} />
            {answered ? (
              <Text style={styles.answer}>{answered}</Text>
            ) : (
              <View style={styles.row}>
                <Button label="Yes, as a practice trade" kind="gold" busy={saying} onPress={() => onYes(s.id)} />
                <Button label="No" onPress={onNo} />
              </View>
            )}
            <Text style={styles.small}>Practice only, no real money. To trade for real you press buy or sell yourself in Robinhood.</Text>
          </>
        ) : null}
        <Text style={styles.small}>{advice.note}</Text>
      </Card>
      {advice.weighed.length ? (
        <Card title="What each side says">
          {advice.weighed.map((w) => (
            <View key={w.id} style={styles.weighed}>
              <Text style={styles.body}><Text style={{ color: sideColor(w.side), fontWeight: '700' }}>{w.side} {w.coin}</Text> ({w.timeframe === '1h' ? 'hourly' : 'daily'}) · {w.agree ? 'they agree' : 'wait'}</Text>
              <Text style={styles.small}>{w.why}</Text>
              <Text style={styles.small}>Candl: {w.candl.verdict}. Order flow: {w.flow.side}. {w.flow.why}</Text>
            </View>
          ))}
        </Card>
      ) : null}
    </>
  );
}

function PracticeTab({ practice }) {
  const r = practice.record;
  return (
    <>
      <Card title="Practice record" tone={colors.gold}>
        <Text style={styles.body}>Practice only. No real money is involved and nothing is sent to Robinhood.</Text>
        <View style={styles.facts}>
          <Fact label="Won" value={String(r.won)} color={colors.buy} />
          <Fact label="Lost" value={String(r.lost)} color={colors.sell} />
          <Fact label="Open" value={String(r.open)} />
          <Fact label="Win rate" value={r.winRate == null ? 'none yet' : pct(r.winRate)} />
        </View>
        <View style={styles.facts}>
          <Fact label="Total result" value={signedR(r.totalR)} />
          <Fact label="Practice balance" value={usd(r.balance)} />
          <Fact label="Started with" value={usd(r.startBalance)} />
        </View>
        <Text style={styles.small}>R is one unit of risk: +1R means a trade made what it risked. Each practice trade risks 1% of the practice balance.</Text>
      </Card>
      {practice.trades.length === 0 ? <Card><Text style={styles.body}>No practice trades yet. They start when you say yes to a suggestion.</Text></Card> : null}
      {practice.trades.map((t) => (
        <Card key={t.id}>
          <Text style={styles.body}><Text style={{ color: sideColor(t.side), fontWeight: '700' }}>{t.side} {t.coin}</Text> · {t.status === 'OPEN' ? 'open' : t.status === 'WON' ? 'won' : 'lost'}{t.timedOut ? ' (closed after 48 hours)' : ''}</Text>
          <View style={styles.facts}>
            <Fact label="Entry" value={price(t.entry)} />
            <Fact label="Target" value={price(t.target)} color={colors.buy} />
            <Fact label="Stop" value={price(t.stop)} color={colors.sell} />
            <Fact label="Result" value={t.r == null ? '-' : signedR(t.r)} color={t.r == null ? null : t.r > 0 ? colors.buy : colors.sell} />
          </View>
          <Text style={styles.small}>Opened {new Date(t.openedAt).toLocaleString()}{t.dollars == null ? '' : ` · ${t.dollars >= 0 ? '+' : '-'}$${Math.abs(t.dollars).toFixed(2)} practice dollars`}</Text>
        </Card>
      ))}
    </>
  );
}

function StrategiesTab({ strategies }) {
  if (!strategies.ready) {
    return <Card title="Strategies"><Text style={styles.body}>The strategy tests are still running. The numbers will appear here once they are real.</Text></Card>;
  }
  return (
    <>
      <Card title="Strategies, tested">
        <Text style={styles.body}>{strategies.summary}</Text>
        <Text style={styles.small}>{strategies.method}</Text>
      </Card>
      {strategies.strategies.map((s) => (
        <Card key={s.key} tone={s.kept ? colors.buy : null}>
          <Text style={styles.body}><Text style={{ fontWeight: '700' }}>{s.name}</Text> · <Text style={{ color: s.kept ? colors.buy : colors.sell }}>{s.kept ? 'kept' : 'rejected'}</Text></Text>
          <Text style={styles.small}>{s.rule}</Text>
          <View style={styles.facts}>
            <Fact label="Win rate" value={s.test.trades ? pct(s.test.winRate) : 'no trades'} />
            <Fact label="Per trade" value={s.test.trades ? signedR(s.test.avgR) : '-'} color={s.test.avgR > 0 ? colors.buy : colors.sell} />
            <Fact label="Total" value={s.test.trades ? signedR(s.test.totalR) : '-'} />
            <Fact label="Trades" value={String(s.test.trades)} />
          </View>
          <Text style={styles.small}>Above: after costs, on the held-back period. Before costs: {pct(s.beforeCosts.winRate)} winners, {signedR(s.beforeCosts.avgR)} per trade.</Text>
          <Text style={styles.small}>{s.verdict}</Text>
          {s.source ? <Text style={styles.small}>Idea from: {s.source}</Text> : null}
        </Card>
      ))}
      <Card><Text style={styles.small}>{strategies.note}</Text></Card>
    </>
  );
}

function CoinsTab({ coins }) {
  const covered = coins.list.filter((c) => c.covered);
  const reasons = {};
  for (const c of coins.list.filter((x) => !x.covered)) (reasons[c.why] ||= []).push(c.ticker);
  return (
    <>
      <Card title="Coins on Robinhood">
        <Text style={styles.body}>Robinhood lists {coins.listed} coins as tradable in its app. Imali can advise on {coins.covered} of them today.</Text>
        <Text style={styles.small}>List read from Robinhood&apos;s public coin availability page on {coins.readOn}. No account was used.</Text>
      </Card>
      <Card title={`Covered (${covered.length})`}>
        <Text style={styles.body}>{covered.map((c) => c.ticker).join(' · ') || 'None right now.'}</Text>
        <Text style={styles.small}>Candl follows these and their order flow is public. The Bitcoin order flow app itself follows Bitcoin only; Imali applies its method to the others.</Text>
      </Card>
      {Object.entries(reasons).map(([why, tickers]) => (
        <Card key={why} title={`Not covered (${tickers.length})`}>
          <Text style={styles.small}>{why}</Text>
          <Text style={styles.body}>{tickers.join(' · ')}</Text>
        </Card>
      ))}
    </>
  );
}

export function Imali() {
  const [tab, setTab] = useState('Imali');
  const [advice, setAdvice] = useState(null);
  const [practice, setPractice] = useState(null);
  const [strategies, setStrategies] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saying, setSaying] = useState(false);
  const [answered, setAnswered] = useState(null);

  // Reads everything again. State is only set once the answers are back.
  const load = useCallback(async () => {
    const [a, p, s] = await Promise.all([getAdvice(), getPractice(), getStrategies()]);
    if (a.ok) { setAdvice(a.advice); setError(null); } else setError(a.error || 'Imali could not work out its advice just now.');
    if (p.ok) setPractice(p);
    if (s.ok) setStrategies(s);
    setLoading(false);
  }, []);

  useEffect(() => {
    // The first read happens just after the screen appears, then once a minute.
    const first = setTimeout(load, 0);
    const timer = setInterval(load, 60000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

  const yes = async (id) => {
    setSaying(true);
    const result = await sayYes(id);
    setSaying(false);
    if (result.record) setPractice(result);
    setAnswered(result.ok ? 'Recorded as a practice trade. Nothing was sent anywhere; see the Practice tab.' : result.why || result.error || 'It could not be recorded.');
  };

  return (
    <View style={styles.root}>
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => { setLoading(true); setAnswered(null); load(); }} tintColor="#fff" />}>
        <View style={styles.inner}>
          <Text accessibilityRole="header" style={styles.title}>Imali</Text>
          <Text style={styles.subtitle}>Crypto suggestions for Robinhood, from order flow and Candl together. Suggestions only.</Text>
          <View style={styles.tabs} accessibilityRole="tablist">
            {TABS.map((name) => (
              <Pressable key={name} accessibilityRole="tab" accessibilityState={{ selected: name === tab }} onPress={() => setTab(name)}
                style={[styles.tab, name === tab ? styles.tabOn : null]}>
                <Text style={[styles.tabLabel, name === tab ? { color: colors.onGold } : null]}>{name}</Text>
              </Pressable>
            ))}
          </View>
          {error ? <Card tone={colors.sell}><Text style={styles.body}>{error}</Text></Card> : null}
          {!advice && loading ? <Card><Text style={styles.body}>Reading the order flow and Candl…</Text></Card> : null}
          {tab === 'Imali' && advice ? <AdviceTab advice={advice} onYes={yes} saying={saying} answered={answered} onNo={() => setAnswered('Left alone. Nothing was recorded.')} /> : null}
          {tab === 'Practice' && practice ? <PracticeTab practice={practice} /> : null}
          {tab === 'Strategies' && strategies ? <StrategiesTab strategies={strategies} /> : null}
          {tab === 'Coins' && advice ? <CoinsTab coins={advice.coins} /> : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 48 },
  inner: { width: '100%', maxWidth: 620, alignSelf: 'center' },
  title: { color: colors.gold, fontSize: 34, fontWeight: '800' },
  subtitle: { color: colors.text2, fontSize: 14, lineHeight: 20, marginTop: 4, marginBottom: 14 },
  tabs: { flexDirection: 'row', backgroundColor: colors.well, borderRadius: 14, padding: 4, gap: 4, marginBottom: 14 },
  tab: { flex: 1, minHeight: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: colors.gold },
  tabLabel: { color: colors.text2, fontSize: 13, fontWeight: '700' },
  card: { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 18, padding: 16, marginBottom: 12, gap: 10 },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  say: { color: colors.text, fontSize: 24, lineHeight: 30, fontWeight: '800' },
  body: { color: colors.text, fontSize: 15, lineHeight: 21 },
  small: { color: colors.text2, fontSize: 13, lineHeight: 18 },
  answer: { color: colors.gold, fontSize: 15, lineHeight: 21, fontWeight: '600' },
  block: { backgroundColor: colors.well, borderRadius: 12, padding: 12, gap: 5 },
  blockTitle: { color: colors.text, fontSize: 14, fontWeight: '700' },
  facts: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  fact: { gap: 2, flexShrink: 1 },
  factLabel: { color: colors.text2, fontSize: 11.5, textTransform: 'uppercase', letterSpacing: 0.6 },
  factValue: { color: colors.text, fontSize: 16, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 10 },
  button: { flex: 1, minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.well, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12 },
  buttonGold: { backgroundColor: colors.gold, borderColor: colors.gold },
  buttonLabel: { color: colors.text, fontSize: 15, fontWeight: '700' },
  weighed: { gap: 3, paddingVertical: 4 },
});

/**
 * アプリのヘッダー、サポート一覧、フッターを表示する
 * 各領域の表示と操作は担当コンポーネントが受け持つ
 * モーダルと設定パネルは別コンポーネントへ分ける
 * このファイルでは通常ページのレイアウトだけを担当する
 */
import { useTranslation } from 'react-i18next'
import * as constant from '../../constant'
import * as data from '../../data'
import type { AppOptionsState } from '../../hooks/useAppOptions'
import type { AppState } from '../../hooks/useAppState'
import type { PanelNavigationActions } from '../../hooks/usePanelNavigation'
import type { CardListModeController } from '../../types/app'
import * as enums from '../../types/enums'
import { getActiveFilterCount } from '../../utils/filterCount'
import { hasAllScheduleSelections } from '../../utils/scoreSettings'
import CardList from '../cardList/CardList'
import EmptyState from '../cardList/EmptyState'
import SortControls from '../filterBar/SortControls'
import AppHeader from '../header/AppHeader'
import { UploadIcon } from '../ui/icons'
import { CardListModeCompletionBarContent } from './CardListModeCompletionBar'

interface AppPageContentProps {
  /** URLを変えずに指定ページへ切り替える */
  onNavigatePage: (page: enums.AppPage) => void
  /** アプリ全体の統合状態 */
  state: AppState
  /** 設定パネルを開閉する操作 */
  navigation: PanelNavigationActions
  /** 保存対象の表示設定とオプション画面操作 */
  options: AppOptionsState
  /** サポート一覧の操作モードと切り替え操作 */
  cardListMode: CardListModeController
  /** 外部操作から下部ナビを表示し直す関数を登録する */
  registerMobileNavigationShow?: (handler: (() => void) | null) => void
  /** データ管理モーダルの開閉状態 */
  dataManagementOpen: boolean
  /** データ管理モーダルを開く関数 */
  onOpenDataManagement: () => void
  /** データ管理モーダルを閉じる関数 */
  onCloseDataManagement: () => void
}

/**
 * 通常表示されるページ本体を組み立てる
 *
 * @param props - アプリ状態、画面遷移、表示設定、手動選択操作
 * @returns ヘッダー、サポート一覧、フッター
 */
export function AppPageContent({
  onNavigatePage,
  state,
  navigation,
  options,
  cardListMode,
  registerMobileNavigationShow,
  dataManagementOpen,
  onOpenDataManagement,
  onCloseDataManagement,
}: AppPageContentProps) {
  const { t } = useTranslation()
  // ヘッダーと本文でデータ管理モーダルの状態を共有し、どちらから開いても同じ表示にする
  // 絞り込み件数と固定パネルの表示状態を、ヘッダー・本文・手動選択バーで共有する
  const activeFilterCount = getActiveFilterCount(state.filters.draftState)
  const contentOffset = state.ui.bothPanelsPinned
    ? constant.CONTENT_TWO_PANEL_OFFSET
    : state.ui.anyPanelPinned
      ? constant.CONTENT_ONE_PANEL_OFFSET
      : ''
  const contentPadding = state.ui.anyPanelPinned ? constant.CONTENT_COMPACT_PADDING : constant.CONTENT_DEFAULT_WIDTH

  return (
    <>
      {/* アプリヘッダー */}
      <AppHeader
        onNavigatePage={onNavigatePage}
        onOpenScoreSettings={navigation.openScoreSettings}
        onPinScoreSettings={navigation.toggleScoreSettingsPin}
        settingsPinned={state.ui.settingsPinned}
        scoreSettingsActive={state.ui.scoreSettingsOpen || state.ui.settingsPinned}
        onOpenSimulator={navigation.openUnitSimulator}
        onPinSimulator={navigation.toggleUnitSimulatorPin}
        simulatorPinned={state.ui.simulatorPinned}
        simulatorActive={state.ui.simulatorOpen || state.ui.simulatorPinned}
        onToggleMobileUncap={navigation.toggleMobileUncapEdit}
        onOpenMobileFilter={() => state.ui.setFilterSortOpen(true)}
        mobileFilterLabel={t(data.getSortModeLabel(state.filters.sortMode))}
        mobileFilterCount={activeFilterCount}
        sortReverse={state.filters.sortReverse}
        onOpenUserCardForm={() => state.ui.setUserCardFormOpen(true)}
        onOpenOptions={options.open}
        dataManagementOpen={dataManagementOpen}
        onOpenDataManagement={onOpenDataManagement}
        onCloseDataManagement={onCloseDataManagement}
        showMobileBottomNav={options.preferences.showMobileBottomNav}
        keepMobileBottomNavFixed={options.preferences.keepMobileBottomNavFixed}
        registerMobileNavigationShow={registerMobileNavigationShow}
      />

      {/* ヘッダーは全幅のまま、本文だけを固定パネルの表示領域に合わせる */}
      <div className={`transition-[padding] duration-300 ${contentOffset}`}>
        <main className={`mx-auto px-4 py-5 sm:px-6 lg:px-8 ${contentPadding}`}>
          {/* ソート・フィルター操作欄 */}
          <SortControls
            count={state.filters.filteredCards.length}
            filters={state.filters}
            onOpenFilterSort={() => state.ui.setFilterSortOpen(true)}
            onOpenScoreSettings={navigation.openScoreSettingsFromList}
            scheduleConfigured={hasAllScheduleSelections(state.scores.scoreSettings)}
            scoreSettingsVisible={state.ui.scoreSettingsOpen || state.ui.settingsPinned}
            compactLayout={state.ui.anyPanelPinned}
          />

          {/* 凸数設定中だけ、スクショから一括入力する画面へのボタンを表示する */}
          {state.ui.uncapEditMode && (
            <button
              type="button"
              className="mb-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white shadow-sm transition-colors hover:bg-blue-700 active:bg-blue-800 sm:w-auto"
              onClick={() => onNavigatePage(enums.AppPage.CardImport)}
            >
              <UploadIcon className="size-4" />
              {t('ui.card_import.title')}
            </button>
          )}

          {/* 絞り込み済みサポートカード一覧 */}
          <CardList
            filteredCards={state.filters.filteredCards}
            cardScores={state.scores.cardScores}
            abilityBadgeMap={state.filters.abilityBadgeMap}
            cardCountCustom={state.scores.countCustom.cardCountCustom}
            settingsPinned={state.ui.anyPanelPinned}
            bothPanelsPinned={state.ui.bothPanelsPinned}
          />
          {/* 絞り込み結果なしの案内 */}
          {state.filters.filteredCards.length === 0 && <EmptyState onClearFilters={state.filters.clearFilters} />}
        </main>

        {/* ページ末尾フッター */}
        <footer
          className={`mx-auto px-4 py-6 text-center sm:px-6 lg:px-8 ${
            state.ui.anyPanelPinned ? '' : constant.CONTENT_DEFAULT_WIDTH
          }`}
        >
          <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">{t('ui.footer')}</p>
        </footer>
      </div>

      {/* 手動選択・除外設定中の完了操作バー */}
      {cardListMode.mode === enums.CardListInteractionModeType.CardExclusionEdit && (
        <CardListModeCompletionBarContent
          label="unit.card_exclusion_select_bar"
          doneLabel="unit.manual_select_done"
          onDone={cardListMode.toggleExclusion}
          showMobileBottomNav={options.preferences.showMobileBottomNav}
        />
      )}
      {cardListMode.mode === enums.CardListInteractionModeType.UnitCardSelect && (
        <CardListModeCompletionBarContent
          label="unit.manual_select_bar"
          doneLabel="unit.manual_select_done"
          onDone={cardListMode.finishManualSelection}
          showMobileBottomNav={options.preferences.showMobileBottomNav}
        />
      )}
    </>
  )
}

/** 実カードに新しいアビリティや回数設定が増えたら、画面比較用の代表カードの不足を知らせる */
import { expect, it } from 'vitest'

import { AllCards } from '../../data'
import type { SupportCard } from '../../types/card'
import { UncapType } from '../../types/enums'
import {
  calculateCardWithSettings,
  createCardScoreCalculationContext,
} from '../../utils/calculator/calculateCardScores'
import { getSelfTriggerEntries } from '../../utils/calculator/cardScoringWasm'
import { createDefaultSettings } from '../../utils/scoreSettings'
import { additionalAbilityCards, targetCardName } from '../../../tests/fixtures/abilityCards'

it('サポカ詳細・点数内訳・自動カウントに現れる全種類を代表カードで比較できる', () => {
  const names = [targetCardName, ...additionalAbilityCards]
  const selected = AllCards.filter((card) => names.includes(card.name))
  expect(selected.map((card) => card.name).sort()).toEqual(names.sort())
  const settings = createDefaultSettings()
  const { effectiveCounts } = createCardScoreCalculationContext(settings)
  function coverage(cards: readonly SupportCard[]) {
    return {
      abilities: new Set(cards.flatMap((card) => card.abilities.map((ability) => ability.name_key))),
      breakdown: new Set(
        cards.flatMap(
          (card) =>
            calculateCardWithSettings(card, UncapType.Four, settings)
              ?.allAbilityDetails.map((row) => row.nameKey)
              .filter(Boolean) ?? [],
        ),
      ),
      counts: new Set(
        cards.flatMap((card) => getSelfTriggerEntries(card, effectiveCounts).map((entry) => entry.actionId)),
      ),
    }
  }
  expect(coverage(selected)).toEqual(coverage(AllCards))
})

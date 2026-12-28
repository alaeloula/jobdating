import type { CorrectionLearner, CorrectionOptions } from './api'
import type { PickerItem } from './Picker'

export const learnerItem = (l: CorrectionLearner): PickerItem => ({ id: l.id, label: `${l.first_name} ${l.last_name}`, hint: `${l.filiere} · ${l.class} · ${l.campus}`, account: l.account })
export const companyItem = (c: CorrectionOptions['companies'][number]): PickerItem => ({ id: c.id, label: c.name, account: c.account })

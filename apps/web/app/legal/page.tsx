// holistic: the Appropriate Legal Notices (AGPL-3.0 sections 0 and 5(d)) and
// the source offer (section 13). Public: see lib/routing/decideRoute.ts.
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Frumkóði og leyfi | Holistic',
  robots: { index: false, follow: false },
}

const SOURCE_URL = 'https://github.com/kristinnsigmars/learnhouse-holistic'
const LICENSE_URL = 'https://www.gnu.org/licenses/agpl-3.0.html'

export default function LegalPage() {
  return (
    <div className="mx-auto max-w-xl space-y-4 px-6 py-16 text-[15px] leading-relaxed text-gray-700">
      <h1 className="text-2xl font-bold text-gray-900">Frumkóði og leyfi</h1>
      <p>
        Kennslustofan er byggð á opna hugbúnaðinum LearnHouse. Holistic breytti hugbúnaðinum árið
        2026.
      </p>
      <p lang="en">Copyright (c) 2022-present LearnHouse, Inc.</p>
      <p>
        Hugbúnaðurinn er gefinn út með leyfinu GNU Affero General Public License, útgáfu 3.0
        (AGPL-3.0). Dreifa má honum og breyta samkvæmt skilmálum leyfisins.{' '}
        <a href={LICENSE_URL} target="_blank" rel="noopener noreferrer" className="underline">
          Lesa leyfistextann (á ensku)
        </a>
      </p>
      <p>Hugbúnaðinum fylgir engin ábyrgð, að því marki sem lög leyfa.</p>
      <p>
        Frumkóði útgáfunnar sem keyrir hér, með öllum breytingum:{' '}
        <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer" className="break-all underline">
          {SOURCE_URL}
        </a>
      </p>
      <p>
        <a href="/" className="underline">
          Til baka
        </a>
      </p>
    </div>
  )
}

import { output, vec4 } from 'three/tsl';
import type { Node, NodeMaterial } from 'three/webgpu';

/**
 * Tandai permukaan yang memantulkan sekitarnya. Dayanya (0-1) dititipkan di alfa gambar adegan (alfa = 1 - daya),
 * dibaca Look untuk menelusuri pantulan. Benda tembus pandang yang digambar di atasnya menutup tanda itu sendiri.
 */
export function reflects(m: NodeMaterial, power: Node<'float'>): void {
  m.outputNode = vec4(output.rgb, power.oneMinus());
}

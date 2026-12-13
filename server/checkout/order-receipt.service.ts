import { orderRepository } from "@server/checkout/order.repository";
import type { OrderEmailView } from "@server/notifications/templates/purchaseConfirmationEmail";

/**
 * The order as its receipt shows it, read when the email is sent (order-updates D1, Q7): the hub's event holds
 * the order id only, never the buyer's address (notifications-core Q7). Null when there is no order or no address.
 */
class OrderReceiptService {
  /** The order's code, as the buyer knows it (order-updates Q8); null when there is no order. */
  async codeOf(orderId: string): Promise<string | null> {
    return (await orderRepository.findById(orderId))?.code ?? null;
  }

  async viewOf(orderId: string): Promise<OrderEmailView | null> {
    const order = await orderRepository.findById(orderId);
    const address = order?.address as OrderEmailView["address"] | null | undefined;
    if (!order || !address) return null;
    // A loop, not flatMap: `withWireItems`'s spread types `shipments` as an intersection that flatMap reads as the raw rows.
    const items: OrderEmailView["items"] = [];
    for (const shipment of order.shipments) {
      for (const item of shipment.items) {
        items.push({ name: item.productName, quantity: item.quantity, unitPrice: item.price, totalPrice: item.price * item.quantity, size: item.size, color: item.color });
      }
    }
    return {
      id: order.id,
      code: order.code,
      status: order.status,
      paymentStatus: order.paymentStatus,
      createdAt: order.createdAt,
      notes: order.notes,
      items,
      itemsTotal: order.itemsTotal,
      discount: order.discount,
      grandTotal: order.grandTotal,
      address,
      shipments: order.shipments.map((s) => ({ estimatedDelivery: s.estimatedDelivery?.toISOString() })),
    };
  }
}

export const orderReceiptService = new OrderReceiptService();

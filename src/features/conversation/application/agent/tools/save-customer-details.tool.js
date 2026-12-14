import { z } from '../../../../../shared/application/validation.js';
import { defineTool } from '../tool.js';

export function createSaveCustomerDetailsTool({ updateCustomerDetails }) {
  return defineTool({
    name: 'save_customer_details',
    description: 'Guarda los datos de contacto que el cliente acaba de dar para el pedido. Envía null en los campos que no dio en este mensaje. El celular debe ser peruano de 9 dígitos que empieza con 9. Si devuelve un error de validación, pide al cliente que corrija ese dato.',
    input: z.object({
      full_name: z.string().max(150).nullable().describe('Nombre completo del cliente o null.'),
      phone: z.string().max(20).nullable().describe('Número de celular o null.'),
      address: z.string().max(255).nullable().describe('Dirección de entrega o null.')
    }),
    async execute({ full_name: fullName, phone, address }, context) {
      const { contact, missing } = await updateCustomerDetails.execute({
        customerId: context.customer.id,
        currentContact: context.state.contact,
        details: { fullName, phone, address }
      });
      context.state = context.state.withContact(contact);
      return { saved: contact, missingCustomerFields: missing };
    }
  });
}

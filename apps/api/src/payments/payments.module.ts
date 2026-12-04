import { Module } from '@nestjs/common';
import { OnlinePaymentsController, RazorpayWebhookController } from './payments.controller';
import { PaymentsService } from './payments.service';

/** Online payments through Razorpay (decision 0078). */
@Module({
  controllers: [OnlinePaymentsController, RazorpayWebhookController],
  providers: [PaymentsService],
  exports: [PaymentsService],
})
export class PaymentsModule {}

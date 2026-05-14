import { Controller, Post, Get, Body } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AiAssistantService } from './ai-assistant.service';
import { ChatDto } from './dto/chat.dto';

@ApiTags('AI Assistant')
@ApiBearerAuth()
@Controller('ai-assistant')
export class AiAssistantController {
  constructor(private readonly aiAssistantService: AiAssistantService) {}

  @Post('chat')
  @ApiOperation({
    summary: 'Chat with the AI business assistant',
    description: 'Send a conversation history and receive an AI-generated response grounded in your live business data.',
  })
  chat(@Body() dto: ChatDto) {
    return this.aiAssistantService.chat(dto);
  }

  @Get('insights')
  @ApiOperation({
    summary: 'Generate proactive business insights',
    description: 'AI analyses current business data and returns 5 prioritised, actionable insights.',
  })
  generateInsights() {
    return this.aiAssistantService.generateInsights();
  }
}

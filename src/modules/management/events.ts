/** Events other modules (e.g. audit) can listen to. Management works without listeners. */
declare module '#core' {
  interface BusEvents {
    'management.roleChanged': {
      guildId: string;
      action: 'add' | 'remove';
      targetId: string;
      roleId: string;
      moderatorId: string;
      reason: string | null;
    };
    'management.channelLock': {
      guildId: string;
      channelId: string;
      locked: boolean;
      moderatorId: string;
      reason: string | null;
    };
    'management.slowmode': {
      guildId: string;
      channelId: string;
      /** 0 = off. */
      seconds: number;
      moderatorId: string;
    };
    'management.announced': {
      guildId: string;
      channelId: string;
      messageId: string;
      url: string;
      moderatorId: string;
      /** Role pinged with the announcement; the guild id means @everyone. */
      pingRoleId: string | null;
    };
  }
}

export {};

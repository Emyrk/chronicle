package characters

import "github.com/Emyrk/chronicle/combatlog/parser/common/messages"

// BumpsBoss forwards add activity to an active boss without starting a pull.
type BumpsBoss struct {
	*Common
	bossEntry uint32
	reason    string
}

func (c *Common) WithBumpBoss(entry uint32, reason string) *BumpsBoss {
	return &BumpsBoss{Common: c, bossEntry: entry, reason: reason}
}

func (c *BumpsBoss) Process(m messages.Message) error {
	if cur, ok := c.Activity.Current(); ok {
		cur.HandleTimeout(m.Date())
	}
	// Dispatch through the wrapper so both direct and periodic activity propagate.
	return ProcessCommonActivity(c, m)
}

func (c *BumpsBoss) Start(reason string, m messages.Message) {
	c.Common.Start(reason, m)
	c.bumpBoss(m)
}

func (c *BumpsBoss) Bump(reason string, m messages.Message) {
	c.Common.Bump(reason, m)
	c.bumpBoss(m)
}

func (c *BumpsBoss) bumpBoss(m messages.Message) {
	for _, candidate := range c.Lookup().ByEntry[c.bossEntry] {
		if boss, ok := candidate.(CharacterBase); ok && boss.IsActive() {
			boss.Bump(c.reason, m)
		}
	}
}

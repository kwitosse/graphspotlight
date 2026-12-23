import { useEffect, useRef } from 'react'
import { Chrome, Source } from './Chrome'
import { mountGroupMembershipEdit } from './recipes/group-membership-edit'
import source from './recipes/group-membership-edit?raw'
import css from './recipes/group-membership-edit.css?raw'

export default {
  title: 'Groups/Membership',
  id: 'group-membership-edit',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const MoveOneService = {
  name: 'Move a node to another group',
  render: function MoveOneService() {
    const host = useRef<HTMLDivElement>(null)
    useEffect(() => {
      if (host.current) return mountGroupMembershipEdit(host.current)
    }, [])
    return (
      <Chrome>
        <h1>Move a node to another group</h1>
        <p>
          Move Ledger worker between Billing and Reporting. Its relationship
          stays connected. Audit is read-only.
        </p>
        <div ref={host} />
        <Source source={source} />
        <Source source={css} label="Copy recipe styles" />
      </Chrome>
    )
  }
}

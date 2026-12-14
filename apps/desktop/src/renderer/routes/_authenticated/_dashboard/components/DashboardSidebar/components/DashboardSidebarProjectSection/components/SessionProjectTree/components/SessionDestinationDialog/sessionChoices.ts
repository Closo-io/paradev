interface Row {
	sessionId: string;
	relationType: string;
	sessionKind: string;
}
type Node<T extends Row> = T & { children: Node<T>[] };
export function sessionChoices<T extends Row>(
	roots: readonly Node<T>[],
	id: string,
	addChild: boolean,
) {
	const rows: Array<{
		row: Node<T>;
		parents: Node<T>[];
		invalid: boolean;
		hasChildren: boolean;
	}> = [];
	const blocked = new Set([id]);
	const visit = (row: Node<T>, parents: Node<T>[]) => {
		if (row.relationType === "archive" || row.sessionKind !== "dialog") return;
		if (row.sessionId === id && addChild)
			for (const ancestor of parents) blocked.add(ancestor.sessionId);
		const current = { row, parents, invalid: false, hasChildren: false };
		rows.push(current);
		const size = rows.length;
		for (const child of row.children) visit(child, [...parents, row]);
		current.hasChildren = rows.length > size;
	};
	for (const root of roots) visit(root, []);
	for (const entry of rows)
		entry.invalid =
			blocked.has(entry.row.sessionId) ||
			(!addChild && entry.parents.some((parent) => parent.sessionId === id));
	return rows;
}
